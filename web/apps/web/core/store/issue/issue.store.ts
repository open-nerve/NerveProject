/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Issue, IssueDetail } from "@nerve/api-client";
import { makeObservable, observable, runInAction } from "mobx";
import { ReconciledByKey } from "@/lib/reconciled";
import { compareIssueTime } from "@/lib/issue-list/issue-order";
import type { ConfirmedIssueChange } from "@/lib/issue-list/paged-groups.changes";
import { inIntake } from "@/lib/intake/status";
import type { IssueReadToken, IssueRootStore, ListPageRead } from "./root.store";

type Entity = Issue | IssueDetail | null;
export type IIssueStore = IssueStore;

/** The sole full issue copy. null is reserved for a successful delete in this session. */
export class IssueStore {
  private readonly canonical = new ReconciledByKey<Entity>();
  private readonly permissionProof = observable.map<string, number>();
  /** The work items hidden with a deleted ancestor (withdraw) that no read has brought back since. */
  private readonly withdrawn = observable.set<string>();
  readonly issuesIdentifierMap: Record<string, string> = {};
  /** The work item this tab made last: its row is drawn as it comes into a list, before the window has it in view. */
  madeLast: string | undefined;
  constructor(private readonly root: IssueRootStore) {
    makeObservable(this, { issuesIdentifierMap: observable });
  }
  /**
   * A list row landing over a held detail keeps the detail's own fields: its HTML, the caller's subscription, its intake
   * row; but over a detail held in an intake, the row says it was accepted since, as lists list none in an intake (P5a
   * R33): nerve's intake row of it now.
   */
  private choose = (held: Entity | undefined, answer: Entity, keepDetail = true): Entity => {
    if (held === null || answer === null) return null;
    if (held && compareIssueTime(answer.updated_at, held.updated_at) < 0) return held;
    const merged =
      keepDetail && held && "description_html" in held && !("description_html" in answer)
        ? {
            ...answer,
            description_html: held.description_html,
            is_subscribed: held.is_subscribed,
            intake: inIntake(held)
              ? { status: "accepted" as const, snoozed_till: null, duplicate_to_id: null }
              : held.intake,
          }
        : { ...answer };
    Object.freeze(merged.assignee_ids);
    Object.freeze(merged.label_ids);
    return Object.freeze(merged);
  };
  acceptRead(answer: Issue | IssueDetail, token: IssueReadToken, from?: ListPageRead): void {
    if (
      !this.root.isReadCurrent(token, [answer.project_id], answer.workspace_id) ||
      !this.root.canSeeIssue(answer) ||
      !this.root.verification.canAccept(answer.id, token)
    )
      return;
    const held = this.canonical.get(answer.id);
    // Any answer brings a withdrawn copy back, as nerve still holds the work item; the newer of the two is shown.
    const withdrawn = this.withdrawn.has(answer.id);
    const heldCurrent =
      !!held &&
      this.root.permissionReads.current(this.permissionProof.get(answer.id) ?? 0, held.workspace_id, [held.project_id]);
    if (
      held === null ||
      (held && heldCurrent && !withdrawn && compareIssueTime(answer.updated_at, held.updated_at) < 0)
    )
      return;
    this.canonical.receive(answer.id, answer, (before, incoming) =>
      this.choose(heldCurrent ? before : undefined, incoming, heldCurrent)
    );
    runInAction(() => {
      this.permissionProof.set(answer.id, token.permission);
      this.withdrawn.delete(answer.id);
    });
    // No list has one that nerve had said is not there: they are to be read again for its return. Nor a withdrawn copy,
    // but each list was marked stale as that was withdrawn: its return changes none of them.
    const before = this.root.verification.wasMissing(answer.id) ? null : held;
    this.root.observeRead(withdrawn ? undefined : before, answer, from);
    this.root.verification.accept(answer.id, token);
    const identifier = this.root.rootStore.projectRoot.project.getProjectIdentifierById(answer.project_id);
    if (identifier) this.addIssueIdentifier(`${identifier}-${answer.sequence_id}`, answer.id);
    this.root.retention.read();
  }
  confirmChange(change: ConfirmedIssueChange, permission: number): void {
    if (!this.root.active) return;
    runInAction(() => {
      const held = this.canonical.get(change.id);
      if (
        change.after &&
        held &&
        this.root.permissionReads.current(this.permissionProof.get(change.id) ?? 0, held.workspace_id, [
          held.project_id,
        ]) &&
        !this.root.permissionReads.current(permission, change.after.workspace_id, [change.after.project_id])
      )
        return;
      const selected = this.canonical.receive(change.id, change.after, this.choose);
      // Publish content and its proof atomically; a rejected older answer keeps both.
      if (change.after && selected !== held) this.permissionProof.set(change.id, permission);
    });
    if (change.after !== null) return;
    this.root.verification.deleted(change.id);
    // The peek at it has nothing left to show, wherever it was deleted from.
    const { issueDetail } = this.root;
    if (issueDetail.getIsIssuePeeked(change.id)) issueDetail.setPeekIssue(undefined);
  }
  /**
   * An ancestor of the item was deleted, by the parents this tab holds, which another's move may have outdated: it is
   * hidden, and a read sent from now on shows it again if nerve still holds it. The answer to a write does not, as
   * nerve may have made the write before the deletion.
   */
  withdraw(issueId: string): void {
    runInAction(() => this.withdrawn.add(issueId));
  }
  /** Deleted, or withdrawn with a deleted ancestor and brought back by no read since. */
  isGone(issueId: string): boolean {
    return this.canonical.get(issueId) === null || this.withdrawn.has(issueId);
  }
  /** Internal proof only: accessors below additionally enforce visibility and verification. */
  held(issueId: string): Entity | undefined {
    return this.canonical.get(issueId);
  }
  /** How many are held. */
  get size(): number {
    return this.canonical.size;
  }
  /** Those held, the one answered last first, without those deleted in this session, which are never let go of. */
  latest(): string[] {
    return this.canonical.latest().filter((id) => this.canonical.get(id) !== null);
  }
  /** Whether what is shown now follows the work item. */
  isFollowed(issueId: string): boolean {
    return this.canonical.isFollowed(issueId);
  }
  /** The work items are as ones never read. */
  forget(ids: ReadonlySet<string>): void {
    runInAction(() => {
      for (const id of ids) {
        this.canonical.forget(id);
        this.permissionProof.delete(id);
        this.withdrawn.delete(id);
      }
      for (const [identifier, id] of Object.entries(this.issuesIdentifierMap))
        if (ids.has(id)) delete this.issuesIdentifierMap[identifier];
    });
  }
  knownDescendants(parentID: string): Issue[] {
    const ids = new Set([parentID]);
    const found: Issue[] = [];
    let more = true;
    while (more) {
      more = false;
      for (const issue of this.canonical.values())
        if (issue?.parent_id && ids.has(issue.parent_id) && !ids.has(issue.id)) {
          ids.add(issue.id);
          found.push(issue);
          more = true;
        }
    }
    return found;
  }
  getIssueById = (issueId: string): Issue | IssueDetail | undefined => {
    const issue = this.canonical.get(issueId);
    return issue &&
      !this.withdrawn.has(issueId) &&
      this.root.canSeeIssue(issue) &&
      this.root.permissionReads.current(this.permissionProof.get(issueId) ?? 0, issue.workspace_id, [
        issue.project_id,
      ]) &&
      !this.root.verification.withholds(issueId)
      ? issue
      : undefined;
  };
  getIssueDetailById = (issueId: string): IssueDetail | undefined => {
    const issue = this.getIssueById(issueId);
    return issue && "description_html" in issue ? issue : undefined;
  };
  refreshAuthoritative = async (
    issueId: string,
    options?: { afterWrite?: boolean }
  ): Promise<IssueDetail | undefined> => {
    const answer = await this.root.verification.refresh(issueId, true, options?.afterWrite);
    if (options?.afterWrite) this.root.assertActive();
    return answer;
  };
  addIssueIdentifier = (identifier: string, id: string): void => {
    if (identifier && id)
      runInAction(() => {
        this.issuesIdentifierMap[identifier] = id;
      });
  };
  getIssueIdByIdentifier = (identifier: string): string | undefined => this.issuesIdentifierMap[identifier];
  getIssuesByIds = (ids: string[], type: "archived" | "un-archived"): (Issue | IssueDetail)[] =>
    ids.flatMap((id) => {
      const issue = this.getIssueById(id);
      return issue && (type === "archived" ? !!issue.archived_at : !issue.archived_at) ? [issue] : [];
    });
}
