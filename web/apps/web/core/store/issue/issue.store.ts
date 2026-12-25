/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Issue, IssueDetail } from "@nerve/api-client";
import { computed, makeObservable, observable, runInAction } from "mobx";
import { ReconciledByKey } from "@/lib/reconciled";
import { compareIssueTime } from "@/lib/issue-order";
import type { ConfirmedIssueChange } from "@/lib/paged-groups";
import { inIntake } from "./intake/status";
import type { IssueReadToken, IssueRootStore } from "./root.store";

type Entity = Issue | IssueDetail | null;
/** The permission proof of a copy withdrawn with a deleted ancestor: older than any read's. */
const WITHDRAWN = -1;
export type IIssueStore = IssueStore;

/** The sole full issue copy. null is reserved for a successful delete in this session. */
export class IssueStore {
  private readonly canonical = new ReconciledByKey<Entity>();
  private readonly permissionProof = observable.map<string, number>();
  readonly issuesIdentifierMap: Record<string, string> = {};
  constructor(private readonly root: IssueRootStore) {
    makeObservable(this, { issuesMap: computed, issuesIdentifierMap: observable });
  }
  get issuesMap(): Readonly<Record<string, Issue | IssueDetail>> {
    return Object.freeze(
      Object.fromEntries(
        this.canonical.values().flatMap((issue) => (issue && this.getIssueById(issue.id) ? [[issue.id, issue]] : []))
      )
    );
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
  acceptRead(answer: Issue | IssueDetail, token: IssueReadToken): void {
    if (
      !this.root.isReadCurrent(token, [answer.project_id], answer.workspace_id) ||
      !this.root.canSeeIssue(answer) ||
      !this.root.verification.canAccept(answer.id, token)
    )
      return;
    const held = this.canonical.get(answer.id);
    const proof = this.permissionProof.get(answer.id) ?? 0;
    const heldCurrent = !!held && this.root.permissionReads.current(proof, held.workspace_id, [held.project_id]);
    if (held === null || (held && heldCurrent && compareIssueTime(answer.updated_at, held.updated_at) < 0)) return;
    this.canonical.receive(answer.id, answer, (before, incoming) =>
      this.choose(heldCurrent ? before : undefined, incoming, heldCurrent)
    );
    runInAction(() => this.permissionProof.set(answer.id, token.permission));
    // No list counts a withdrawn copy, and each was marked stale as it was withdrawn: its return changes none of them.
    this.root.observeRead(proof === WITHDRAWN ? undefined : held, answer);
    this.root.verification.accept(answer.id, token);
    const identifier = this.root.rootStore.projectRoot.project.getProjectIdentifierById(answer.project_id);
    if (identifier) this.addIssueIdentifier(`${identifier}-${answer.sequence_id}`, answer.id);
  }
  confirmChange(change: ConfirmedIssueChange, permission: number): void {
    if (!this.root.active) return;
    runInAction(() => {
      const held = this.canonical.get(change.id);
      const proof = this.permissionProof.get(change.id) ?? 0;
      if (
        change.after &&
        held &&
        this.root.permissionReads.current(proof, held.workspace_id, [held.project_id]) &&
        !this.root.permissionReads.current(permission, change.after.workspace_id, [change.after.project_id])
      )
        return;
      const selected = this.canonical.receive(change.id, change.after, this.choose);
      // Publish content and its proof atomically; a rejected older answer keeps both. nerve may have made this write
      // before the deletion that withdrew the item, so it does not bring the item back.
      if (change.after && selected !== held && proof !== WITHDRAWN) this.permissionProof.set(change.id, permission);
    });
    if (change.after === null) this.root.verification.deleted(change.id);
  }
  /**
   * An ancestor of the item was deleted, by the parents this tab holds, which another's move may have outdated: it is
   * hidden, and a read sent from now on shows it again if nerve still holds it.
   */
  withdraw(issueId: string): void {
    runInAction(() => this.permissionProof.set(issueId, WITHDRAWN));
  }
  /** Deleted, or withdrawn with a deleted ancestor and brought back by no read since. */
  isGone(issueId: string): boolean {
    return this.canonical.get(issueId) === null || this.permissionProof.get(issueId) === WITHDRAWN;
  }
  /** Internal proof only: accessors below additionally enforce visibility and verification. */
  held(issueId: string): Entity | undefined {
    return this.canonical.get(issueId);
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
      this.root.canSeeIssue(issue) &&
      this.root.permissionReads.current(this.permissionProof.get(issueId) ?? 0, issue.workspace_id, [
        issue.project_id,
      ]) &&
      !this.root.verification.isUncertain(issueId)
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
