/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type {
  Issue,
  IssueDetail,
  IssueListPage,
  IssueLink,
  IssueUpdate,
  IssueComment,
  IssueReaction,
  IssueActivity,
  DescriptionVersion,
  Draft,
} from "@nerve/api-client";
import { expect } from "vitest";
import type { Group } from "@/lib/issue-list/paged-groups";
import { rowParts } from "@/lib/issue-list/paged-groups.counters";
import type { Endpoint, FakeNerve } from "@/lib/auth/fake-nerve";
import { track, until } from "@/lib/auth/fake-time";
import { setAfter } from "@/lib/set-change";
import type { IssueListBinding } from "./helpers/issue-list-binding";

/** A complete service response fixture, never used to fill a production create request. */
export const issueOf = (id: string, projectId = "A", workspaceId = "id-ws"): Issue => ({
  id,
  project_id: projectId,
  workspace_id: workspaceId,
  sequence_id: 1,
  name: id,
  sort_order: 1000,
  state_id: "state",
  priority: "none",
  label_ids: [],
  assignee_ids: [],
  cycle_id: null,
  module_ids: [],
  sub_issues_count: 0,
  link_count: 0,
  attachment_count: 0,
  parent_id: null,
  created_at: "2026-10-28T00:00:00Z",
  updated_at: "2026-10-28T00:00:00Z",
  start_date: null,
  target_date: null,
  completed_at: null,
  archived_at: null,
  created_by_id: "actor",
  updated_by_id: "actor",
});

/** A detail answer includes HTML, the caller's subscription and the intake row; a list row deliberately does not. */
export const issueDetailOf = (id: string, projectId = "A"): IssueDetail => ({
  ...issueOf(id, projectId),
  description_html: "<p>Server detail</p>",
  is_subscribed: false,
  intake: null,
});

/** The work item as nerve makes it of an update's request: its fields as given, its sets by what goes in and out. */
export function updatedBy(issue: IssueDetail, body: unknown): IssueDetail {
  const { add_label_ids, remove_label_ids, add_assignee_ids, remove_assignee_ids, ...rest } = body as IssueUpdate;
  const { add_module_ids, remove_module_ids, ...fields } = rest;
  return {
    ...issue,
    ...(fields as Partial<IssueDetail>),
    label_ids: setAfter(issue.label_ids, { add: add_label_ids, remove: remove_label_ids }),
    assignee_ids: setAfter(issue.assignee_ids, { add: add_assignee_ids, remove: remove_assignee_ids }),
    module_ids: setAfter(issue.module_ids, { add: add_module_ids, remove: remove_module_ids }),
  };
}

/** A flat server page; opaque continuation tokens are copied, never interpreted. */
export const issuePageOf = (data: Issue[], nextCursor: string | null = null): IssueListPage => ({
  total: data.length,
  data,
  next_cursor: nextCursor,
});

export const issueLinkOf = (id: string, issueId = "x"): IssueLink => ({
  id,
  issue_id: issueId,
  title: null,
  url: "https://example.test/",
  metadata: {},
  created_by_id: null,
  created_at: "2026-10-30T00:00:00Z",
  updated_at: "2026-10-30T00:00:00Z",
});

export const issueCommentOf = (id: string, issueId = "x"): IssueComment => ({
  id,
  issue_id: issueId,
  actor_id: "actor",
  comment_html: `<p>${id}</p>`,
  edited_at: null,
  created_at: "2026-10-30T00:00:00.123456Z",
  updated_at: "2026-10-30T00:00:00.123456Z",
  reactions: [],
});

export const issueReactionOf = (id: string, issueId = "x", actorId = "u-actor"): IssueReaction => ({
  id,
  issue_id: issueId,
  actor_id: actorId,
  reaction: "128077",
  created_at: "2026-10-30T00:00:00.123456Z",
});

/** Start an operation and hold its one real HTTP request until the test answers it. */
export async function requestedIssue<T>(nerve: FakeNerve, request: () => Promise<T>, endpoint: Endpoint) {
  const at = nerve.calls.length;
  const promise = request();
  const result = track(promise);
  await until(() => nerve.calls.length > at || result.settled, "issue request");
  expect(result.settled).toBe(false);
  expect(nerve.calls).toHaveLength(at + 1);
  const call = nerve.calls[at]!;
  expect([call.method, call.path]).toEqual(endpoint);
  return { result, call, promise };
}

/** Shared pure list fixtures; no transport or second entity cache. */
export const listContext = (
  query: import("@/lib/issue-list/queries").ProjectIssueQuery = {}
): import("@/lib/issue-list/paged-groups").ListContext => ({
  scope: "project",
  projectID: "A",
  query: { order_by: "sort_order", ...query },
  currentUserID: "actor",
  catalog: { states: new Map(), labels: new Map(), members: new Map(), cycles: new Map(), modules: new Map() },
});
let pageSource = 0;
export const pageMeta = (
  part: import("@/lib/issue-list/paged-groups.refs").PagePart | null = null,
  lower: import("@/lib/issue-list/paged-groups").Boundary | null = null
): import("@/lib/issue-list/paged-groups").PageReadMeta => ({
  askedAfter: pageSource,
  sourceID: ++pageSource,
  part,
  first: lower === null,
  resetCounters: [],
  rowParts: [],
  ranges: new Map(
    part && lower ? [[JSON.stringify([part.group, part.subgroup]), { lower, upper: null, complete: false }]] : []
  ),
});
export const listIssue = (id: string, key: number, changes: Partial<Issue> = {}): Issue => ({
  ...issueOf(id),
  sort_order: key,
  ...changes,
});
export const listRow = (
  id: string,
  key: number,
  updatedAt = "2026-10-28T00:00:00Z"
): import("@/lib/issue-list/paged-groups").Row => ({ id, key, updatedAt });
export const listGroup = (
  total: number,
  rows: import("@/lib/issue-list/paged-groups").Row[] = [],
  complete = false,
  edge = 10
): Group => ({
  total,
  rows,
  nextCursor: complete ? null : "opaque-next",
  boundary: { id: "edge", key: edge },
  cursorBoundary: { id: "edge", key: edge },
  stale: false,
});

/** Real session stores and directory responses shared by issue HTTP behavior tests. */
export async function issueStoreTab() {
  const [{ RootStore }, { FakeNerve }, { workspaceOf, loadWorkspaces }, { projectOf, loadProjects }, { runInAction }] =
    await Promise.all([
      import("@/store/root.store"),
      import("@/lib/auth/fake-nerve"),
      import("@/store/workspace/fake-workspaces"),
      import("@/store/project/fake-projects"),
      import("mobx"),
    ]);
  const nerve = new FakeNerve();
  const api = nerve.client();
  const app = new RootStore(api);
  const workspace = workspaceOf("ws");
  const project = projectOf("A", workspace.id, { id: "A" });
  runInAction(() => {
    app.router.setQuery({ workspaceSlug: workspace.slug, projectId: project.id });
  });
  await loadWorkspaces(nerve, app.workspaceRoot, [workspace]);
  await loadProjects(nerve, app.projectRoot.project, workspace, [project]);
  nerve.calls.length = 0;
  return { app, nerve, api, workspace, project };
}

/**
 * Someone else has made the work item this, as a read of the tab's beside the lists' own tells it: those are to be read
 * again where that moved it.
 */
export function changedElsewhere({ app }: Awaited<ReturnType<typeof issueStoreTab>>, issue: Issue): void {
  app.issue.acceptListIssues([issue], app.issue.captureRead());
}

/** The list as a page has it that shows all of its groups or cells: what of it is due, and has it read. */
export function wholeView(list: IssueListBinding) {
  const visible = () => (list.value ? rowParts(list.value) : []);
  return {
    due: () => list.due(visible()),
    refreshStale: () => list.refreshStale(visible()),
    retryFailed: () => list.retryFailed(visible()),
  };
}

/** nerve deletes the work item and this tab's stores confirm it; whatever else is out stays out. */
export async function deletedIssue({ app, nerve }: Awaited<ReturnType<typeof issueStoreTab>>, id: string) {
  const root = app.issue;
  const sent = await requestedIssue(nerve, () => root.writes.deleteIssue(id, root.scope("ws", "A")), [
    "DELETE",
    `/api/v0/issues/${id}`,
  ]);
  sent.call.answer(new Response(null, { status: 204 }));
  await sent.promise;
}

export function issueActivityOf(id: string, issueId = "x", projectId = "A"): IssueActivity {
  return {
    id,
    issue_id: issueId,
    project_id: projectId,
    actor_id: "u-actor",
    field: "name",
    verb: "updated",
    old_value: "before",
    new_value: "after",
    old_identifier: null,
    new_identifier: null,
    created_at: "2026-10-30T00:00:00.123456789Z",
  };
}

export const descriptionVersionOf = (id: string, issueId = "x"): DescriptionVersion => ({
  id,
  issue_id: issueId,
  owned_by_id: "actor",
  created_at: "2026-10-30T00:00:00Z",
  last_saved_at: "2026-10-30T00:01:00.123456789Z",
});

export const draftOf = (id: string, workspaceId = "id-ws"): Draft => ({
  id,
  workspace_id: workspaceId,
  project_id: "A",
  payload: { name: id, description_html: "<p>draft</p>", label_ids: ["label"], assignee_ids: ["actor"] },
  created_at: "2026-10-30T00:00:00.000000001Z",
  updated_at: "2026-10-30T00:00:00.000000001Z",
});

/** A workspace list's pure context (M7/P6b spec 2.3): workspace ws's flat list, as the caller reads it. */
export const workspaceListContext = (
  query: import("@/lib/issue-list/queries").WorkspaceIssueQuery = {}
): import("@/lib/issue-list/paged-groups").ListContext => ({
  scope: "workspace",
  workspaceSlug: "ws",
  workspaceID: "id-ws",
  query: { order_by: "sort_order", ...query },
  currentUserID: "actor",
  catalog: { states: new Map(), labels: new Map(), members: new Map(), cycles: new Map(), modules: new Map() },
});
