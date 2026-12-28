// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// What is under an expanded sub-work item of the detail: a list of its own, which hears of its reads as the first does.
import { act } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { TSubIssueOperations } from "@nerve/types";
import { draw, host, takeDown } from "@/lib/fake-dom";
import { json } from "@/lib/auth/fake-nerve";
import { issueDetailOf, issueOf } from "@/store/issue/fake-issues";
import { issueStoreTab } from "@/store/issue/fake-issue-tab";
import { stateOf } from "@/store/project/fake-projects";
import { SubIssuesListRoot } from "./root";

let tab: Awaited<ReturnType<typeof issueStoreTab>>;
beforeEach(async () => {
  vi.useFakeTimers();
  tab = await issueStoreTab();
});
afterEach(async () => {
  await takeDown();
  tab.app.dispose();
});

it("a sub-work item expanded again shows what was put under it meanwhile", async () => {
  const under = (id: string) => ({ ...issueOf(id), parent_id: "child" });
  let below = [under("one")];
  const child = () => ({
    ...issueOf("child"),
    parent_id: "parent",
    sub_issues_count: below.length,
    updated_at: `2026-10-2${below.length}T00:00:00Z`,
  });
  tab.nerve.respond = (call) => {
    if (call.path === "/api/v0/issues/parent/sub-issues") call.answer(json(200, { data: [child()] }));
    if (call.path === "/api/v0/issues/child/sub-issues") call.answer(json(200, { data: below }));
    if (call.path === "/api/v0/issues/child") call.answer(json(200, { ...issueDetailOf("child"), ...child() }));
    if (call.path === "/api/v0/projects/A/states")
      call.answer(json(200, { data: [stateOf(tab.project, "Todo", "unstarted", 1, { id: "state" })] }));
  };
  const { issue } = tab.app;
  issue.issues.acceptRead({ ...issueDetailOf("parent"), sub_issues_count: 1 }, issue.captureRead());
  const { subIssues } = issue.issueDetail;
  const read = subIssues.fetchSubIssues("ws", "A", "parent");
  await vi.advanceTimersByTimeAsync(100);
  await read;
  subIssues.filters.getSubIssueFilters("parent");
  await draw(
    <MemoryRouter>
      <SubIssuesListRoot
        workspaceSlug="ws"
        projectId="A"
        parentIssueId="parent"
        rootIssueId="parent"
        spacingLeft={6}
        canEdit
        openRowDialog={() => {}}
        subIssueOperations={{ fetchSubIssues: subIssues.fetchSubIssues } as unknown as TSubIssueOperations}
      />
    </MemoryRouter>,
    tab.app as never
  );
  const rowsAfterPress = async () => {
    const expand = host.querySelector<HTMLButtonElement>('[data-issue-id="child"] button[aria-expanded]')!;
    await act(async () => expand.click());
    await act(async () => vi.advanceTimersByTimeAsync(100));
    return [...host.querySelectorAll("[data-issue-id]")].map((row) => row.getAttribute("data-issue-id"));
  };
  expect(await rowsAfterPress()).toEqual(["child", "one"]);
  expect(await rowsAfterPress()).toEqual(["child"]);
  below = [under("one"), under("two")];
  // what was read before is shown at once, and what is read now as it comes
  expect(await rowsAfterPress()).toEqual(["child", "one", "two"]);
});
