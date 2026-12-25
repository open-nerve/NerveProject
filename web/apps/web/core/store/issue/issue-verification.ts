/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { IssueDetail } from "@nerve/api-client";
import { observable, runInAction } from "mobx";
import { ApiError } from "@/lib/api-error";
import { SessionChangedError } from "@/lib/auth/token-manager";
import type { IssueListBinding } from "./helpers/issue-list-binding";
import type { IssueReadToken, IssueRootStore } from "./root.store";

type Verification = {
  id: string;
  status: "pending" | "missing" | "error" | "unconfirmed";
  /** The last read that ended could not confirm the copy held: nobody is shown that until a read does. */
  withheld: boolean;
  error?: unknown;
  freshnessFloor: number;
  identity: string;
};
export type VerificationRound = {
  users: number;
  ids: Map<string, VerificationRequest>;
  scopes: Set<IssueListBinding>;
};
type VerificationRequest = { identity: string; token?: IssueReadToken; promise: Promise<IssueDetail | undefined> };

/** Root-owned metadata only. All entity evidence stays in IssueStore. */
export class IssueVerification {
  private readonly records = observable.map<string, Verification>({}, { deep: false });
  private readonly affected = new Map<string, Set<IssueListBinding>>();
  private readonly inFlight = observable.map<string, VerificationRequest>({}, { deep: false });
  private current?: VerificationRound;
  constructor(private readonly root: IssueRootStore) {}
  begin(fresh = false): VerificationRound {
    // Explicit recovery owns new completed-id dedupe and scope budgets even if an old read is still out.
    if (fresh) this.current = undefined;
    const round = (this.current ??= { users: 0, ids: new Map(), scopes: new Set() });
    ++round.users;
    return round;
  }
  end(round: VerificationRound): void {
    if (--round.users === 0 && this.current === round) this.current = undefined;
  }
  /** Whether the copy held is not to be shown. One that is only being read again is: nothing says it is wrong. */
  withholds(id: string): boolean {
    return this.records.get(id)?.withheld ?? false;
  }
  /**
   * Whether nerve has yet to say what the work item is: a read of it is out, or failed and can be tried again. An item
   * not shown meanwhile is not gone.
   */
  isUnsettled(id: string): boolean {
    return this.records.has(id) && !this.isMissing(id);
  }
  /** A final owner read found no visible entity; consumers may retire local input without changing verification. */
  isMissing(id: string): boolean {
    const record = this.records.get(id);
    return record?.identity === this.identity(id) && record.status === "missing";
  }
  getError(id: string): unknown {
    const record = this.records.get(id);
    return record?.identity === this.identity(id) ? record.error : undefined;
  }
  deleted(id: string): void {
    runInAction(() => this.records.delete(id));
    this.affected.delete(id);
  }
  isVerifying(list: IssueListBinding): boolean {
    return [...this.inFlight.keys()].some((id) => this.affected.get(id)?.has(list) || this.belongs(id, list));
  }
  hasRefusal(list: IssueListBinding): boolean {
    return [...this.records.values()].some(
      (record) => !!record.error && (this.affected.get(record.id)?.has(list) || this.belongs(record.id, list))
    );
  }
  canAccept(id: string, token: IssueReadToken): boolean {
    return token.serial > (this.records.get(id)?.freshnessFloor ?? -1);
  }
  accept(id: string, token: IssueReadToken): void {
    if (this.canAccept(id, token)) {
      const error = this.records.get(id)?.error;
      if (error) for (const list of this.affected.get(id) ?? []) list.clearVerificationError(error);
      runInAction(() => this.records.delete(id));
    }
  }
  blocksPage(list: IssueListBinding, token: IssueReadToken): boolean {
    return [...this.records.values()].some(
      (record) =>
        (this.affected.get(record.id)?.has(list) || this.belongs(record.id, list)) &&
        token.serial <= record.freshnessFloor
    );
  }
  private belongs(id: string, list: IssueListBinding): boolean {
    const issue = this.root.issues.held(id);
    return (
      !!issue &&
      list.covers({
        projectID: issue.project_id,
        workspaceID: issue.workspace_id,
        workspaceSlug: list.scope.workspaceSlug,
      })
    );
  }
  require(id: string, list: IssueListBinding): void {
    // A deleted item has nothing left to verify: no read would settle a record of it.
    if (!this.root.active || this.root.issues.held(id) === null) return;
    const lists = this.affected.get(id) ?? new Set<IssueListBinding>();
    lists.add(list);
    this.affected.set(id, lists);
    const round = this.begin();
    if (round.ids.get(id)?.identity === this.identity(id) && !this.records.has(id)) {
      this.end(round);
      return;
    }
    if (!this.records.has(id)) this.expect(id, this.root.readSerial);
    // Start after synchronous confirmation has published the authoritative write answer.
    void this.request(id, round, false)
      .catch(() => {})
      .finally(() => this.end(round));
  }
  async drain(list: IssueListBinding, round: VerificationRound): Promise<void> {
    await Promise.all(
      [...this.affected]
        .filter(
          ([id, lists]) => (lists.has(list) || this.belongs(id, list)) && (this.records.has(id) || round.ids.has(id))
        )
        .map(([id, lists]) => {
          lists.add(list);
          return this.request(id, round, false);
        })
    );
  }
  async retry(list: IssueListBinding): Promise<boolean> {
    const ids = [...this.records.keys()].filter((id) => this.affected.get(id)?.has(list) || this.belongs(id, list));
    if (!ids.length) return false;
    const round = this.begin(true);
    try {
      await Promise.all(ids.map((id) => this.request(id, round, true)));
      return true;
    } finally {
      this.end(round);
    }
  }
  async refresh(id: string, retryStaleDetail = true, afterWrite = false): Promise<IssueDetail | undefined> {
    this.root.assertActive();
    const lists = this.affected.get(id) ?? new Set<IssueListBinding>();
    for (const list of this.root.listsForIssue(id)) lists.add(list);
    this.affected.set(id, lists);
    const round = this.begin(true);
    try {
      return await this.request(id, round, true, retryStaleDetail, afterWrite ? this.root.readSerial : undefined);
    } finally {
      this.end(round);
    }
  }
  private identity(id: string): string {
    const held = this.root.issues.held(id);
    return this.root.permissionReads.identity(held?.workspace_id, held ? [held.project_id] : []);
  }
  /**
   * From now on only a read sent after serial says what the work item is. What the last one said of it, by the
   * caller's permissions now, holds until then.
   */
  private expect(id: string, serial: number): void {
    const identity = this.identity(id);
    const last = this.records.get(id);
    const said = last?.identity === identity ? last : undefined;
    runInAction(() =>
      this.records.set(id, {
        id,
        status: "pending",
        withheld: said?.withheld ?? false,
        error: said?.error,
        freshnessFloor: serial,
        identity,
      })
    );
  }
  private request(
    id: string,
    round: VerificationRound,
    explicit: boolean,
    retryStaleDetail = true,
    minimumSerial?: number
  ): Promise<IssueDetail | undefined> {
    const held = this.root.issues.held(id);
    // No record either of one deleted, or of a project the caller has left: no read would settle it.
    if (held === null || (held && !this.root.canSeeIssue(held))) return Promise.resolve(undefined);
    const identity = this.identity(id);
    // A completed resource write needs evidence sent after that write, even without list consumers.
    if (minimumSerial !== undefined) this.expect(id, minimumSerial);
    const existing = [this.inFlight.get(id), round.ids.get(id)].find(
      (request) =>
        request?.identity === identity &&
        (minimumSerial === undefined || !request.token || request.token.serial > minimumSerial)
    );
    if (existing) {
      // A genuinely pending request can span rounds; its completion still dedupes this joining round.
      round.ids.set(id, existing);
      return existing.promise;
    }
    const record = this.records.get(id);
    if (record && record.identity === identity && record.status !== "pending" && !explicit)
      return record.error ? Promise.reject(record.error) : Promise.resolve(undefined);
    if (!record || record.identity !== identity || explicit) this.expect(id, this.root.readSerial);
    const request: VerificationRequest = { identity, promise: undefined as never };
    const job = Promise.resolve()
      .then(() => this.read(id, round, retryStaleDetail, request))
      .finally(() => {
        if (this.inFlight.get(id) === request) runInAction(() => this.inFlight.delete(id));
      });
    request.promise = job;
    round.ids.set(id, request);
    runInAction(() => this.inFlight.set(id, request));
    return job;
  }
  private async read(
    id: string,
    round: VerificationRound,
    retryStaleDetail: boolean,
    request: VerificationRequest
  ): Promise<IssueDetail | undefined> {
    this.root.assertActive();
    const { identity } = request;
    // The item's own deletion ends its verification too.
    const ownsRequest = () => this.inFlight.get(id) === request && this.root.issues.held(id) !== null;
    if (!ownsRequest()) return undefined;
    if (this.identity(id) !== identity) return undefined;
    const held = this.root.issues.held(id);
    if (held && !this.root.canSeeIssue(held)) return undefined;
    if (!held) {
      const { workspaceSlug, projectId } = this.root;
      if (
        !workspaceSlug ||
        !projectId ||
        this.root.rootStore.user.permission.getProjectRoleByWorkspaceSlugAndProjectId(workspaceSlug, projectId) ===
          undefined
      )
        return undefined;
    }
    const projects = held ? [held.project_id] : [];
    const token = this.root.captureRead();
    request.token = token;
    const lists = () => [...(this.affected.get(id) ?? [])];
    for (const list of lists()) list.markVerificationStale(id);
    const current = () => ownsRequest() && this.root.isPermitted(token, projects, held?.workspace_id);
    let answer: IssueDetail;
    try {
      answer = await this.root.api.get(id);
    } catch (error) {
      if (!current() || error instanceof SessionChangedError) return undefined;
      const missing = error instanceof ApiError && error.status === 404;
      runInAction(() =>
        this.records.set(id, {
          id,
          status: missing ? "missing" : "error",
          withheld: true,
          error: missing ? undefined : error,
          freshnessFloor: this.root.readSerial,
          identity: this.identity(id),
        })
      );
      for (const list of lists()) list.markVerificationStale(id, missing ? undefined : error);
      if (missing) {
        await this.refreshScopes(lists(), round, current);
        return undefined;
      }
      throw error;
    }
    if (!ownsRequest() || !this.root.isPermitted(token, [answer.project_id], answer.workspace_id)) return undefined;
    // Another item's deletion meanwhile, which may have taken this one along, only voids the copy the answer brings.
    if (this.root.deletedSince(token.serial, [answer.project_id], answer.workspace_id))
      return this.root.issues.held(id) ? this.read(id, round, retryStaleDetail, request) : undefined;
    this.root.issues.acceptRead(answer, token);
    const uncertain = this.records.get(id);
    if (uncertain) {
      const latest = this.root.issues.held(id);
      // The copy held is newer than the answer. Taken while this read was out, a write's answer say, it is what
      // overtook it, and a read sent now is past both; else a row alone is worth one more try for its detail.
      const overtaken = latest !== held;
      if (
        latest &&
        this.root.canSeeIssue(latest) &&
        (overtaken || (retryStaleDetail && !("description_html" in latest)))
      )
        return this.read(id, round, overtaken && retryStaleDetail, request);
      const error = new Error("The issue detail was superseded; retry the read");
      runInAction(() => this.records.set(id, { ...uncertain, status: "unconfirmed", withheld: true, error }));
      for (const list of lists()) list.markVerificationStale(id, error);
      return undefined;
    }
    await this.refreshScopes(lists(), round, current);
    return current() ? this.root.issues.getIssueDetailById(id) : undefined;
  }
  private async refreshScopes(
    lists: IssueListBinding[],
    round: VerificationRound,
    current: () => boolean
  ): Promise<void> {
    await Promise.all(
      lists.map(async (list) => {
        if (!current() || !list.isVisible || round.scopes.has(list)) return;
        round.scopes.add(list);
        await list.refreshVerification(round);
      })
    );
  }
}
