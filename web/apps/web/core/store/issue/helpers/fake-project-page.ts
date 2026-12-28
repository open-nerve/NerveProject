/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// A project's page, for the tests of its list (base-issues.*.test.ts): a tab's real stores over a fake nerve. A test file
// that uses it mocks @/lib/auth/api-client, as the stores' own tests do.
import { runInAction } from "mobx";
import { json } from "@/lib/auth/fake-nerve";
import { listIssue, requestedIssue } from "../fake-issues";
import { issueStoreTab } from "../fake-issue-tab";

type Tab = Awaited<ReturnType<typeof issueStoreTab>>;

/** The page whose list, grouped by state in the user's own order, is not read yet. */
export async function projectPageTab(): Promise<Tab> {
  const tab = await issueStoreTab();
  runInAction(() => {
    tab.app.issue.projectIssuesFilter.filters.A = {
      richFilters: {},
      displayProperties: undefined,
      kanbanFilters: undefined,
      displayFilters: { layout: "list", group_by: "state", order_by: "sort_order" },
    };
  });
  return tab;
}

/** Reads its list: the states A and B hold five work items each, and nerve gives the first of each. */
export async function loadProjectPage({ app, nerve }: Pick<Tab, "app" | "nerve">) {
  const request = await requestedIssue(nerve, () => app.issue.projectIssues.fetchIssues("ws", "A", { limit: 10 }), [
    "GET",
    "/api/v0/projects/A/issues",
  ]);
  request.call.answer(
    json(200, {
      total: 10,
      groups: [
        { key: "A", total: 5, data: [listIssue("a", 10, { state_id: "A" })], next_cursor: "A:c/?" },
        { key: "B", total: 5, data: [listIssue("b", 10, { state_id: "B" })], next_cursor: "B:c/?" },
      ],
    })
  );
  return request.promise;
}
