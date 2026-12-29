/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Issue, IssueCreate, IssueDetail as IssueDetailAnswer, TriageIntakeIssueRequest } from "@nerve/api-client";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { oneAtATime } from "@/lib/one-at-a-time";
import type { ConfirmedIssueChange } from "@/lib/issue-list/paged-groups.changes";
import { settleEach, WRITES_PER_PROJECT, type Outcomes } from "@/lib/settle-each";
import type { IssueListBinding } from "./helpers/issue-list-binding";
import type { IssueChange } from "@nerve/types";
import { inIntake } from "@/lib/intake/status";
import { changeBody, createBody, intakeUpdateBody } from "./issue-write-fields";
import { IssueWriteConfirmation, type WritesRoot } from "./issue-write-confirm";
import { IssueWriteIntake } from "./issue-write-intake";
import { answerOrRead } from "./issue-write-unanswered";
import type { IssueWriteScope } from "./root.store";

export type IssueDrop = NonNullable<ConfirmedIssueChange["drop"]> & { binding?: IssueListBinding };
/** An acceptance whose read again gave nothing (R34): nothing for a project list to confirm, and no refusal. */
class Unread extends Error {}

/**
 * A change sent to nerve and, once nerve confirms it, written into every held copy: one queue per issue and the
 * commands with their request bodies (P6b R1); the writes in flight and the confirmation are its confirmation's
 * (issue-write-confirm.ts), whose observePendingRead it forwards, and those of a work item of an intake its intake
 * route's (issue-write-intake.ts).
 */
export class IssueWrites {
  private readonly queues = new Map<string, Promise<void>>();
  private readonly dragQueue = oneAtATime();
  private readonly confirmation: IssueWriteConfirmation;
  private readonly intakeRoute: IssueWriteIntake;
  constructor(private readonly root: WritesRoot) {
    this.confirmation = new IssueWriteConfirmation(root);
    this.intakeRoute = new IssueWriteIntake(root);
  }
  /** Whether a change is out, or waits for its turn, or reads again what it has changed. */
  get busy(): boolean {
    return this.root.unanswered.saving || this.queues.size > 0;
  }
  /** Keeps a read that arrived while a write to its issue is out, for that write's confirmation; false if none is out. */
  observePendingRead(after: Issue): boolean {
    return this.confirmation.observePendingRead(after);
  }
  /**
   * Sends a change in its turn of each of the work items; it says as nerve has answered it (UnansweredChanges). Queued
   * operations must not enqueue another write.
   */
  enqueueIssueChanges<T>(
    ids: readonly string[],
    operation: (answered: () => void) => Promise<T>,
    requestedScope?: Pick<IssueWriteScope, "workspaceSlug" | "projectID">
  ): Promise<T> {
    return this.root.unanswered.count((answered) => this.inTurn(ids, () => operation(answered), requestedScope));
  }
  /** Reserve every affected ID before yielding. */
  private inTurn<T>(
    ids: readonly string[],
    operation: () => Promise<T>,
    requestedScope?: Pick<IssueWriteScope, "workspaceSlug" | "projectID">
  ): Promise<T> {
    const ordered = [...new Set(ids)].toSorted();
    const permission = this.root.permissionReads.capture();
    const scopes = new Map<string, Set<string>>();
    const remember = (workspaceID: string, projectID: string) => {
      const projects = scopes.get(workspaceID) ?? new Set<string>();
      projects.add(projectID);
      scopes.set(workspaceID, projects);
    };
    for (const id of ordered) {
      const issue = this.root.issues.held(id);
      if (issue) remember(issue.workspace_id, issue.project_id);
    }
    if (requestedScope) {
      const workspace = this.root.rootStore.workspaceRoot.getWorkspaceBySlug(requestedScope.workspaceSlug);
      if (!workspace) return Promise.reject(new SessionChangedError());
      remember(workspace.id, requestedScope.projectID);
    }
    const run = Promise.all(ordered.map((id) => this.queues.get(id))).then(() => {
      this.root.assertActive();
      // Preserve the initiating permission lifetime, including an observed loss/recovery while waiting.
      const current = scopes.size
        ? [...scopes].every(([workspace, projects]) =>
            this.root.permissionReads.current(permission, workspace, [...projects], true)
          )
        : this.root.permissionReads.current(permission, undefined, [], true);
      if (!current) throw new SessionChangedError();
      return operation();
    });
    const tail = run.then(
      () => undefined,
      () => undefined
    );
    for (const id of ordered) this.queues.set(id, tail);
    void tail.then(() => {
      for (const id of ordered) if (this.queues.get(id) === tail) this.queues.delete(id);
      return undefined;
    });
    return run;
  }
  createIssue(scope: IssueWriteScope, input: IssueCreate): Promise<IssueDetailAnswer> {
    const body = createBody(input);
    return this.root.unanswered.count((answered) =>
      this.confirmCreation(scope, () => this.root.api.create(scope.projectID, body).finally(answered))
    );
  }
  /** Freeze existing list evidence before sending, then confirm the new issue in every held view. */
  confirmCreation(
    scope: Pick<IssueWriteScope, "workspaceSlug" | "workspaceID">,
    send: () => Promise<IssueDetailAnswer>
  ): Promise<IssueDetailAnswer> {
    const sent = async () => {
      const answer = await send();
      this.root.issues.madeLast = answer.id;
      return answer;
    };
    return this.confirmation.write(undefined, scope, sent).then((answer) => answer!);
  }
  /** Sends a change of the work item, made in its turn of what it is then held as. */
  updateIssue(
    id: string,
    makeChange: (held: Issue) => IssueChange,
    drop: IssueDrop | undefined,
    operationScope: IssueWriteScope
  ): Promise<IssueDetailAnswer> {
    const root = this.root;
    const dragPermission = drop ? root.permissionReads.capture() : undefined;
    const update = (answered: () => void) =>
      this.inTurn([id], async () => {
        root.assertActive();
        if (
          dragPermission !== undefined &&
          !root.permissionReads.current(dragPermission, operationScope.workspaceID, [operationScope.projectID], true)
        )
          throw new SessionChangedError();
        // Where it goes is decided by the work item held in its turn: one accepted while this waited goes to /issues.
        const detail = root.issues.getIssueDetailById(id);
        if (detail && inIntake(detail))
          return this.intakeRoute.edit(id, operationScope, () => {
            const change = makeChange(detail);
            const body = intakeUpdateBody(changeBody(change));
            return answerOrRead(root, detail, change, () => root.intakeApi.update(id, body)).finally(answered);
          });
        return (await this.confirmation.write(
          id,
          operationScope,
          (held) => {
            if (!held) throw new Error("Issue has not been read");
            const change = makeChange(held);
            return answerOrRead(root, held, change, () => root.api.update(id, changeBody(change))).finally(answered);
          },
          drop
        ))!;
      });
    // A drop is counted from now on, though another has to be in its place before it takes its turn.
    return root.unanswered.count((answered) => (drop ? this.dragQueue(() => update(answered)) : update(answered)));
  }
  /** Sends a change of the work item (P7a spec 2.2, R3); what it puts on and takes off is told of meanwhile (Sends). */
  changeIssue(id: string, change: IssueChange, scope: IssueWriteScope): Promise<IssueDetailAnswer> {
    const sets = [change.labels, change.assignees, change.modules];
    const targets = sets.flatMap((set) => (set?.add ?? []).concat(set?.remove ?? []));
    const request = () => this.updateIssue(id, () => change, undefined, scope);
    return targets.length > 0 ? this.root.sends.during(id, targets, request) : request();
  }
  /**
   * Sends the change of each of the work items, no more at once than nerve takes of a project (P7b spec 2.9, R6); each
   * one's outcome. They are counted as one until the last of them is sent, counted itself from then on as those before
   * it were: at times nerve has answered all that were sent, and the next waits for what is read again after them.
   */
  changeEach(ids: readonly string[], change: IssueChange, scope: IssueWriteScope): Promise<Outcomes> {
    let unsent = ids.length;
    return this.root.unanswered.count((allCounted) =>
      settleEach(ids, WRITES_PER_PROJECT, (id) => {
        const sent = this.changeIssue(id, change, scope);
        unsent -= 1;
        if (unsent === 0) allCounted();
        return sent;
      })
    );
  }
  deleteIssue(id: string, scope: IssueWriteScope): Promise<void> {
    return this.enqueueIssueChanges(
      [id],
      async (answered) => {
        await this.confirmation.write(id, scope, async () => {
          await this.root.api.delete(id).finally(answered);
          return null;
        });
      },
      scope
    );
  }
  archiveIssue(id: string, scope: IssueWriteScope): Promise<IssueDetailAnswer> {
    return this.enqueueIssueChanges(
      [id],
      async (answered) =>
        (await this.confirmation.write(id, scope, () => this.root.api.archive(id).finally(answered)))!,
      scope
    );
  }
  unarchiveIssue(id: string, scope: IssueWriteScope): Promise<IssueDetailAnswer> {
    return this.enqueueIssueChanges(
      [id],
      async (answered) =>
        (await this.confirmation.write(id, scope, () => this.root.api.unarchive(id).finally(answered)))!,
      scope
    );
  }
  /**
   * Triages the work item of an intake in its turn (P5a spec 2.4, R34): its intake lists take nerve's answer, the work
   * item is read again from after it, the counts are fetched again. An acceptance is confirmed as a creation (R4): each
   * held list's evidence frozen before it is sent, the read again goes into every project list held, once; one that
   * gave nothing leaves them as they are and fails nothing. Any other triage reads its detail's activity and comments
   * again after the work item.
   */
  triageIntake(id: string, body: TriageIntakeIssueRequest, scope: IssueWriteScope): Promise<void> {
    const { root, intakeRoute } = this;
    const send = (answered: () => void) =>
      intakeRoute.triage(id, scope, () => root.intakeApi.triage(id, body).finally(answered));
    const accept = (answered: () => void) =>
      this.confirmCreation(scope, async () => {
        const read = await send(answered);
        if (!read) throw new Unread();
        return read;
      }).then(
        () => undefined,
        (error: unknown) => {
          if (!(error instanceof Unread)) throw error;
        }
      );
    return this.enqueueIssueChanges(
      [id],
      async (answered) => {
        if (body.status === "accepted") await accept(answered);
        else if (await send(answered))
          await root.issueDetail.refreshAfterChange(scope.workspaceSlug, scope.projectID, id);
      },
      scope
    );
  }
  /** Deletes the work item of an intake in its turn, on the intake's route (P5a spec 2.4). */
  deleteIntake(id: string, scope: IssueWriteScope): Promise<void> {
    const request = async (answered: () => void) => {
      await this.root.intakeApi.delete(id).finally(answered);
      return null;
    };
    return this.enqueueIssueChanges(
      [id],
      (answered) => this.intakeRoute.delete(id, scope, () => request(answered)),
      scope
    );
  }
}
