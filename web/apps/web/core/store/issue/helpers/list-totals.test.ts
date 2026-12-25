/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// What a page says of how many work items its list, a board's columns and its lanes hold, after nerve gave some of its
// groups again by themselves. nerve's list is FakeIssueLists, whose answers follow from the work items it holds.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ProjectIssueQuery } from "@/services/issue/issue-list.service";
import { json } from "@/lib/auth/fake-nerve";
import { FakeIssueLists } from "../fake-issue-lists";
import { issueDetailOf, issueStoreTab, listIssue, requestedIssue } from "../fake-issues";

vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: {}, publicClient: {} }));
const binding = vi.hoisted(() => ({ app: undefined as unknown }));
vi.mock("@/lib/store-context", () => ({
  get rootStore() {
    return binding.app;
  },
}));

let tab: Awaited<ReturnType<typeof issueStoreTab>>;
let nerve: FakeIssueLists;
beforeEach(async () => {
  vi.useFakeTimers();
  tab = await issueStoreTab();
  binding.app = tab.app;
  tab.nerve.respond = (call) => {
    if (call.path === "/api/v0/projects/A/issues") nerve.answer(call);
  };
});
afterEach(() => {
  tab.app.dispose();
  vi.useRealTimers();
});

const A = { state_id: "A", priority: "high" } as const;
/** The project's page, its list read by the query. */
async function page(query: ProjectIssueQuery) {
  const { projectIssues } = tab.app.issue;
  await projectIssues.fetchIssues("ws", "A", { limit: 10, query: { order_by: "sort_order", ...query } });
  return projectIssues;
}
/** Someone else's work item, beside those of the list, which a read of its group alone brings. */
async function another(query: ProjectIssueQuery, id: string, part: { group: string; subgroup?: string }) {
  const issues = await page(query);
  nerve.set(listIssue(id, 20, A));
  tab.app.issue.projectIssues.currentList!.markMembershipStale(undefined, listIssue(id, 20, A));
  await issues.currentList!.refreshStale([part]);
  return issues;
}
async function archived(id: string) {
  const { writes } = tab.app.issue;
  const sent = await requestedIssue(tab.nerve, () => writes.archiveIssue(id, tab.app.issue.scope("ws", "A")), [
    "POST",
    `/api/v0/issues/${id}/archive`,
  ]);
  const at = "2026-10-29T00:00:00Z";
  sent.call.answer(json(200, { ...issueDetailOf(id), ...listIssue(id, 10, A), archived_at: at, updated_at: at }));
  await sent.promise;
}

it("a list still has the work item its group was read again with, once the one it had before is archived", async () => {
  nerve = new FakeIssueLists([listIssue("a", 10, A)]);
  const issues = await another({ group_by: "state_id" }, "b", { group: "A" });
  expect([issues.total, issues.pageTotal("A"), issues.getGroupIssueCount("A")]).toEqual([2, 2, 2]);
  await archived("a");
  expect([issues.total, issues.pageTotal("A"), issues.getGroupIssueCount("A")]).toEqual([1, 1, 1]);
});

it("a board's column and lane count the cell that was read again", async () => {
  nerve = new FakeIssueLists([listIssue("a", 10, A)]);
  const query = { group_by: "state_id", sub_group_by: "priority" } as const;
  const issues = await another(query, "b", { group: "A", subgroup: "high" });
  const counts = () => [
    issues.total,
    issues.getGroupIssueCount("A"),
    issues.getGroupIssueCount("A", "high"),
    issues.getGroupIssueCount(undefined, "high", true),
  ];
  expect(counts()).toEqual([2, 2, 2, 2]);
  await archived("a");
  expect(counts()).toEqual([1, 1, 1, 1]);
});
