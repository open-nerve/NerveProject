/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Draft, DraftCreate, DraftUpdate, IssueDetail } from "@nerve/api-client";
import { observable, runInAction } from "mobx";
import { problemCode } from "@/lib/api-error";
import { oneAtATime } from "@/lib/one-at-a-time";
import { compareCodePoints, compareIssueTime } from "@/lib/issue-list/issue-order";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { allows } from "@/lib/permissions";
import { sendInTurn, type Change, type Turn } from "../issue-details/change";
import { DetailResource } from "../issue-details/resource";
import type { IssueReadToken, IssueRootStore, IssueWriteScope } from "../root.store";

type Drafts = { data: Draft[]; total?: number; next_cursor?: string | null; listed: boolean };
type DraftScope = Pick<IssueWriteScope, "workspaceSlug" | "workspaceID">;
type DraftTurn = Turn<Drafts, DraftScope>;
/** What a change saves, made of the draft as it is in the change's turn. */
type DraftInput = (held: Draft) => DraftUpdate;
const empty = (): Drafts => ({ data: [], listed: false });
function merged(before: Draft[], incoming: Draft[]): Draft[] {
  const rows = new Map(before.map((row) => [row.id, row]));
  for (const row of incoming) {
    const old = rows.get(row.id);
    if (!old || compareIssueTime(old.updated_at, row.updated_at) <= 0) rows.set(row.id, row);
  }
  return [...rows.values()].toSorted(
    (a, b) => compareIssueTime(b.created_at, a.created_at) || compareCodePoints(b.id, a.id)
  );
}
export type IWorkspaceDraftIssues = WorkspaceDraftIssues;
export class WorkspaceDraftIssues {
  private readonly resources = observable.map<string, DetailResource<Drafts>>({}, { deep: false });
  private readonly reads = observable.map<string, "init-loader" | "pagination">();
  private readonly mutations = observable.map<symbol, { workspaceID: string; token: IssueReadToken }>(
    {},
    { deep: false }
  );
  private readonly queues = new Map<string, ReturnType<typeof oneAtATime>>();
  constructor(readonly issueStore: IssueRootStore) {}
  canRead = (ws: string): boolean => {
    const workspace = this.issueStore.rootStore.workspaceRoot.getWorkspaceBySlug(ws);
    return this.issueStore.active && !!workspace && allows("issue_draft.write", workspace.role);
  };
  private held(ws: string | undefined) {
    const workspace = ws && this.issueStore.rootStore.workspaceRoot.getWorkspaceBySlug(ws);
    return workspace && this.canRead(ws!) ? this.resources.get(workspace.id) : undefined;
  }
  private entry(ws: string): DetailResource<Drafts> {
    if (!this.canRead(ws)) throw new SessionChangedError();
    const workspace = this.issueStore.rootStore.workspaceRoot.getWorkspaceBySlug(ws)!;
    let resource = this.resources.get(workspace.id);
    if (!resource) {
      resource = new DetailResource(this.issueStore, { workspaceID: workspace.id, projectIDs: [], member: "alone" });
      runInAction(() => this.resources.set(workspace.id, resource!));
    }
    return resource;
  }
  getDrafts = (ws: string) => this.held(ws)?.value?.data;
  getTotal = (ws: string) => this.held(ws)?.value?.total;
  hasMore = (ws: string) => this.held(ws)?.value?.next_cursor != null;
  getError = (ws: string) => this.held(ws)?.error;
  getIssueById = (id: string, ws = this.issueStore.workspaceSlug) =>
    this.held(ws)?.value?.data.find((row) => row.id === id);
  getLoader = (ws: string) => {
    const resource = this.held(ws);
    if (!resource) return undefined;
    if (resource.loading) return this.reads.get(resource.scope.workspaceID);
    return [...this.mutations.values()].some(
      (row) =>
        row.workspaceID === resource.scope.workspaceID && this.issueStore.isPermitted(row.token, [], row.workspaceID)
    )
      ? "mutation"
      : undefined;
  };
  private validate(rows: Draft[], resource: DetailResource<Drafts>, id?: string) {
    if (rows.some((row) => row.workspace_id !== resource.scope.workspaceID || (id !== undefined && row.id !== id)))
      throw new SessionChangedError();
  }
  fetchIssues = async (ws: string, next = false): Promise<Draft[]> => {
    const resource = this.entry(ws);
    const before = resource.value;
    if (next && before?.next_cursor === null) return before.data;
    const cursor = next ? (before?.next_cursor ?? undefined) : undefined;
    runInAction(() => this.reads.set(resource.scope.workspaceID, next ? "pagination" : "init-loader"));
    const answer = await resource.fetch(async (read) => {
      const page = await this.issueStore.draftApi.list(ws, cursor === undefined ? {} : { cursor });
      if (!read.isCurrent()) throw new SessionChangedError();
      this.validate(page.data, resource);
      if (cursor !== undefined && cursor === page.next_cursor) throw new Error("Repeated draft cursor");
      return { ...page, data: merged(next ? (before?.data ?? []) : [], page.data), listed: true };
    });
    if (!answer) throw new SessionChangedError();
    return answer.data;
  };
  retry = async (ws: string): Promise<void> => {
    const resource = this.entry(ws);
    if (!(await resource.retryConfirmationRead())) await this.fetchIssues(ws);
  };
  /**
   * Takes its turn among the changes of the draft, or, without id, among the creations of the workspace. It goes on only
   * under the session and the permissions of when it was asked for.
   */
  private async inTurn<T>(
    ws: string,
    id: string | undefined,
    run: (turn: DraftTurn, answered: () => void) => Promise<T>
  ): Promise<T> {
    const root = this.issueStore;
    const resource = this.entry(ws);
    const { workspaceID } = resource.scope;
    const turn = { resource, scope: { workspaceSlug: ws, workspaceID }, token: root.captureRead("alone") };
    const key = id ?? `new:${workspaceID}`;
    let queue = this.queues.get(key);
    if (!queue) {
      queue = oneAtATime();
      this.queues.set(key, queue);
    }
    return root.unanswered.count((answered) =>
      queue(async () => {
        root.assertPermitted(turn.token, turn.scope);
        const operation = Symbol("draft mutation");
        runInAction(() => this.mutations.set(operation, { workspaceID, token: turn.token }));
        try {
          return await run(turn, answered);
        } finally {
          runInAction(() => this.mutations.delete(operation));
        }
      })
    );
  }
  private change = <A>(ws: string, id: string | undefined, change: Change<Drafts, A, DraftScope>): Promise<A> =>
    this.inTurn(ws, id, (turn, answered) => this.send(turn, id, change, answered));
  /** Sends a change in its turn. nerve's answer that it has the draft no longer takes that off the list. */
  private async send<A>(
    turn: DraftTurn,
    id: string | undefined,
    change: Change<Drafts, A, DraftScope>,
    answered: () => void
  ): Promise<A> {
    try {
      return await sendInTurn(this.issueStore, turn, change, answered);
    } catch (error) {
      if (id && problemCode(error) === "issue.draft_not_found") this.remove(turn, id);
      throw error;
    }
  }
  /** The list again, which alone tells how many there are; not before the user has opened it. */
  private readonly refreshTotal = async (_: unknown, { resource, scope, token }: DraftTurn): Promise<void> => {
    if (resource.value?.listed)
      await resource.refreshAfterConfirmation(() => this.fetchIssues(scope.workspaceSlug), token);
  };
  private remember({ resource, token }: DraftTurn, row: Draft) {
    resource.receive(empty(), token, (held) => ({ ...(held ?? empty()), data: merged(held?.data ?? [], [row]) }));
  }
  private remove({ resource, token }: DraftTurn, id: string) {
    resource.receive(empty(), token, (held) => ({
      ...(held ?? empty()),
      data: (held?.data ?? []).filter((row) => row.id !== id),
      total: undefined,
    }));
  }
  createIssue = (ws: string, input: DraftCreate): Promise<Draft> =>
    this.change(ws, undefined, {
      send: () => this.issueStore.draftApi.create(ws, input),
      land: (row, turn) => {
        this.validate([row], turn.resource);
        this.remember(turn, row);
        turn.resource.confirm((value) => ({ ...value, total: undefined }), turn.token);
      },
      follow: this.refreshTotal,
    });
  private async readDraft(turn: DraftTurn, id: string): Promise<Draft> {
    this.issueStore.assertPermitted(turn.token, turn.scope);
    const now = await this.issueStore.draftApi.get(id);
    this.issueStore.assertPermitted(turn.token, turn.scope);
    this.validate([now], turn.resource, id);
    this.remember(turn, now);
    return now;
  }
  /**
   * A save takes the place of the whole payload, so it names the draft it was made of: nerve refuses one that another
   * tab has saved since, and it is made once more, of the draft read again. So is a draft read that the list, read again
   * under its form, does not hold: it may be on a page further down.
   */
  private saving = (id: string, input: DraftInput): Change<Drafts, Draft, DraftScope> => ({
    send: async (turn) => {
      const { draftApi } = this.issueStore;
      const made = (held: Draft): DraftUpdate => ({ ...input(held), base_updated_at: held.updated_at });
      const first = made(this.getIssueById(id, turn.scope.workspaceSlug) ?? (await this.readDraft(turn, id)));
      try {
        return await draftApi.update(id, first);
      } catch (error) {
        if (problemCode(error) !== "issue.draft_changed") throw error;
      }
      return draftApi.update(id, made(await this.readDraft(turn, id)));
    },
    land: (row, turn) => {
      this.validate([row], turn.resource, id);
      this.remember(turn, row);
    },
  });
  updateIssue = (ws: string, id: string, input: DraftInput): Promise<Draft> =>
    this.change(ws, id, this.saving(id, input));
  deleteIssue = (ws: string, id: string): Promise<void> =>
    this.change(ws, id, {
      send: () => this.issueStore.draftApi.delete(id),
      land: (_, turn) => this.remove(turn, id),
      follow: this.refreshTotal,
    });
  /**
   * Saves the draft, which saved then hears, and publishes it, in one turn: nerve is asked twice, and has answered once
   * the second is.
   */
  moveIssue = (ws: string, id: string, input: DraftInput, saved: (row: Draft) => void): Promise<IssueDetail> =>
    this.inTurn(ws, id, async (turn, answered) => {
      const root = this.issueStore;
      saved(await this.send(turn, id, this.saving(id, input), () => {}));
      const publishing: Change<Drafts, IssueDetail, DraftScope> = {
        send: () => {
          root.assertPermitted(turn.token, turn.scope);
          return root.draftApi.publish(id);
        },
        land: (answer) => {
          if (answer.workspace_id !== turn.scope.workspaceID) throw new SessionChangedError();
          this.remove(turn, id);
        },
      };
      const issue = await root.writes.confirmCreation(turn.scope, () => this.send(turn, id, publishing, answered));
      root.assertPermitted(turn.token, turn.scope);
      await this.refreshTotal(issue, turn);
      return issue;
    });
}
