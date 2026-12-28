/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, vi } from "vitest";
import { issueDetailOf, issueOf, requestedIssue } from "./fake-issues";
import { issueStoreTab } from "./fake-issue-tab";
import { json } from "@/lib/auth/fake-nerve";
import { IssueListBinding } from "./helpers/issue-list-binding";

// A project's lists by state, and a work item the user has moved in them whose place is inferred until it is read
// (inferredMove); for the tests of what the stores hold of the work items.

export let tab: Awaited<ReturnType<typeof issueStoreTab>>;

beforeEach(async () => {
  vi.useFakeTimers();
  tab = await issueStoreTab();
});

afterEach(() => {
  tab.app.dispose();
});

export const version = (n: number) => `2026-10-28T00:00:00.00000000${n}Z`;

export const accept = (issue: ReturnType<typeof issueOf>) =>
  tab.app.issue.acceptListIssues([issue], tab.app.issue.captureRead());

export const list = (limit = 10) =>
  new IssueListBinding(tab.app.issue, {
    scope: "project",
    workspaceSlug: "ws",
    workspaceID: "id-ws",
    projectID: "A",
    query: { group_by: "state_id", order_by: "sort_order", limit },
  });

export const load = async (binding: IssueListBinding, page: unknown) => {
  const read = await requestedIssue(tab.nerve, () => binding.fetchFirst(), ["GET", "/api/v0/projects/A/issues"]);
  read.call.answer(json(200, page));
  return read.promise;
};

// A page received while PATCH is out proves absence at the old position, but excludes the new position.
export async function inferredMove() {
  const first = list();
  const second = list(20);
  const before = { ...issueOf("x"), state_id: "A", sort_order: 5 };
  accept(before);
  const writing = await requestedIssue(
    tab.nerve,
    () =>
      tab.app.issue.writes.updateIssue(
        "x",
        () => ({ state_id: "B", sort_order: 20 }),
        undefined,
        tab.app.issue.scope("ws", "A")
      ),
    ["PATCH", "/api/v0/issues/x"]
  );
  const page = {
    total: 10,
    groups: [
      { key: "A", total: 4, data: [], next_cursor: null },
      { key: "B", total: 6, data: [{ ...issueOf("b"), state_id: "B", sort_order: 10 }], next_cursor: "next" },
    ],
  };
  await load(first, page);
  await load(second, page);
  const after = { ...issueDetailOf("x"), state_id: "B", sort_order: 20, updated_at: version(2) };
  writing.call.answer(json(200, after));
  await writing.promise;
  await vi.advanceTimersByTimeAsync(1);
  return { first, second, after };
}
