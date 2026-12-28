/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Issue } from "@nerve/api-client";
import { afterEach, beforeEach, expect, vi } from "vitest";
import { runInAction } from "mobx";
import { issueDetailOf, issueOf, issuePageOf, requestedIssue } from "./fake-issues";
import { issueStoreTab } from "./fake-issue-tab";
import { json } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { IssueListBinding } from "./helpers/issue-list-binding";
import { loadProjects, projectOf } from "@/store/project/fake-projects";

// Each kind of write of a work item (operate), and lists that hold it before the write: the project's, its archive's and
// a member's, read (copies) or not; for the tests of what a write does to them all.

export let tab: Awaited<ReturnType<typeof issueStoreTab>>;

beforeEach(async () => {
  vi.useFakeTimers();
  tab = await issueStoreTab();
});

afterEach(() => {
  tab.app.dispose();
});

export const version = (n: number) => `2026-10-28T00:00:00.00000000${n}Z`;

export const accept = (issue: Issue) => tab.app.issue.acceptListIssues([issue], tab.app.issue.captureRead());

export type Kind = "create" | "update" | "delete" | "archive" | "unarchive" | "drag";

export const kinds: Kind[] = ["create", "update", "delete", "archive", "unarchive", "drag"];

export const endpoint = (kind: Kind): ["GET" | "POST" | "PATCH" | "DELETE", string] => [
  kind === "delete" ? "DELETE" : kind === "update" || kind === "drag" ? "PATCH" : "POST",
  kind === "create"
    ? "/api/v0/projects/A/issues"
    : `/api/v0/issues/x${kind === "archive" || kind === "unarchive" ? "/" + kind : ""}`,
];

export function operate(kind: Kind, source?: IssueListBinding): Promise<unknown> {
  const root = tab.app.issue;
  const scope = root.scope("ws", "A");
  if (kind === "create") return root.writes.createIssue(scope, { name: "x" });
  if (kind === "delete") return root.writes.deleteIssue("x", scope);
  if (kind === "archive") return root.writes.archiveIssue("x", scope);
  if (kind === "unarchive") return root.writes.unarchiveIssue("x", scope);
  return root.writes.updateIssue(
    "x",
    () => ({ name: "changed", sort_order: 500 }),
    kind === "drag" ? { group: "", binding: source } : undefined,
    scope
  );
}

export const endpointOf = (binding: IssueListBinding): ["GET", string] => [
  "GET",
  binding.scope.scope !== "project"
    ? "/api/v0/workspaces/ws/members/actor/issues"
    : `/api/v0/projects/${binding.scope.projectID}/issues`,
];

export const bindingOf = (kind: "project" | "archived" | "profile", group = false, projectID = "A") =>
  new IssueListBinding(
    tab.app.issue,
    kind === "profile"
      ? {
          scope: "member",
          workspaceSlug: "ws",
          workspaceID: "id-ws",
          userID: "actor",
          query: { relation: "created", order_by: "sort_order", ...(group ? { group_by: "state_id" } : {}) },
        }
      : {
          scope: "project",
          workspaceSlug: "ws",
          workspaceID: "id-ws",
          projectID,
          query: {
            order_by: "sort_order",
            ...(kind === "archived" ? { archived: true } : {}),
            ...(group ? { group_by: "state_id" } : {}),
          },
        }
  );

export async function load(binding: IssueListBinding, page: unknown) {
  const read = await requestedIssue(tab.nerve, () => binding.fetchFirst(), endpointOf(binding));
  read.call.answer(json(200, page));
  await read.promise;
}

/** The work item before and after a write of the kind, held but for a creation, and three lists read and three not. */
export async function copies(kind: Kind) {
  const before = { ...issueDetailOf("x"), archived_at: kind === "unarchive" ? version(1) : null };
  if (kind !== "create") accept(before);
  const lists = [bindingOf("project"), bindingOf("archived"), bindingOf("profile")];
  /** The work item as the i-th list has it before the write: the second is the archive. */
  const held = (i: number) => (kind !== "create" && (i === 1) === !!before.archived_at ? before : undefined);
  /** The i-th list as nerve gives it before the write. */
  const page = (i: number) => {
    const issue = held(i);
    return issuePageOf(issue ? [issue] : []);
  };
  for (const [i, binding] of lists.entries()) {
    // oxlint-disable-next-line no-await-in-loop
    await load(binding, page(i));
  }
  runInAction(() => {
    tab.app.issue.projectIssues.currentList = lists[0];
    tab.app.issue.archivedIssues.currentList = lists[1];
    tab.app.issue.profileIssues.currentList = lists[2];
  });
  const unfetched = [bindingOf("project"), bindingOf("archived"), bindingOf("profile")];
  const after = {
    ...issueDetailOf("x"),
    name: "changed",
    sort_order: 500,
    updated_at: version(2),
    archived_at: kind === "archive" ? version(2) : null,
  };
  /** The work item as the i-th list is to have it after the write. */
  const confirmed = (i: number) => (kind !== "delete" && (i === 1) === !!after.archived_at ? after : undefined);
  return { before, after, lists, unfetched, held, page, confirmed };
}

export function assertRows(binding: IssueListBinding, issue: Issue | undefined) {
  const root = tab.app.issue;
  const facade = [root.projectIssues, root.archivedIssues, root.profileIssues].find(
    (store) => store.currentList === binding
  );
  if (facade) expect(facade.getIssueIds()).toEqual(issue ? [issue.id] : []);
  expect(binding.value?.total).toBe(issue ? 1 : 0);
  expect(binding.group()?.total).toBe(issue ? 1 : 0);
  expect(binding.group()?.rows).toEqual(
    issue ? [{ id: issue.id, key: issue.sort_order, updatedAt: issue.updated_at }] : []
  );
}

export const grouped = (totals = [5, 4]) => ({
  total: 9,
  groups: [
    {
      key: "A",
      total: totals[0],
      data: [{ ...issueOf("edge-a"), state_id: "A", sort_order: 10 }],
      next_cursor: "a-next",
    },
    {
      key: "B",
      total: totals[1],
      data: [{ ...issueOf("edge-b"), state_id: "B", sort_order: 10 }],
      next_cursor: "b-next",
    },
  ],
});

export async function missingReplay() {
  const root = tab.app.issue;
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [
    tab.project,
    projectOf("B", tab.workspace.id, { id: "B" }),
  ]);
  const other = bindingOf("project", false, "B");
  await load(other, issuePageOf([issueOf("other", "B")]));

  accept({ ...issueOf("x"), state_id: "A", sort_order: 5 });
  const first = bindingOf("project", true);
  const second = bindingOf("profile", true);
  const archive = bindingOf("archived", true);
  const write = await requestedIssue(
    tab.nerve,
    () => root.writes.updateIssue("x", () => ({ state_id: "B", sort_order: 20 }), undefined, root.scope("ws", "A")),
    ["PATCH", "/api/v0/issues/x"]
  );
  const page = {
    total: 10,
    groups: [
      { key: "A", total: 4, data: [], next_cursor: null },
      { key: "B", total: 6, data: [{ ...issueOf("edge"), state_id: "B", sort_order: 10 }], next_cursor: "next" },
    ],
  };
  await load(first, page);
  await load(second, page);
  await load(archive, issuePageOf([]));
  const after = { ...issueDetailOf("x"), state_id: "B", sort_order: 20, updated_at: version(2) };
  write.call.answer(json(200, after));
  await write.promise;
  await until(
    () => tab.nerve.to("/api/v0/issues/x").filter((call) => call.method === "GET").length === 1,
    "one replay verification"
  );
  expect(root.issues.getIssueById("x")).toEqual(after);
  return { first, second, archive, other, after, verify: tab.nerve.calls.at(-1)! };
}
