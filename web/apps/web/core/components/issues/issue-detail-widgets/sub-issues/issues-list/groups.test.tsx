// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// The sub-work items of a work item's detail grouped by assignee: one with several is in the group of each, as in
// nerve's lists, and one of a person who left the project or is its guest is in his. Stores and HTTP are real.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { EIssueFilterType } from "@nerve/constants";
import type { TSubIssueOperations } from "@nerve/types";
import { EIssuesStoreType } from "@nerve/types";
import { StoreContext } from "@/hooks/store/store-context";
import { json } from "@/lib/auth/fake-nerve";
import { issueDetailOf, issueOf, issueStoreTab } from "@/store/issue/fake-issues";
import { loadWorkspaceMembers, membershipOf } from "@/store/member/workspace/fake-members";
import { loadProjectMembers, projectMemberOf, stateOf } from "@/store/project/fake-projects";
import { SubIssuesListRoot } from "./root";

const bound = vi.hoisted(() => ({ app: undefined as unknown }));
vi.mock("@/hooks/store/store-context", async () => ({
  StoreContext: (await import("react")).createContext(undefined),
  get rootStore() {
    return bound.app;
  },
}));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "subs" } }, publicClient: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "subs" }) }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
// a row's own controls are not the grouping's
vi.mock("./list-item", () => ({ SubIssuesListItem: ({ issueId }: { issueId: string }) => <li>{issueId}</li> }));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let tab: Awaited<ReturnType<typeof issueStoreTab>>;
let host: HTMLDivElement;
let view: ReturnType<typeof createRoot>;
beforeEach(async () => {
  vi.useFakeTimers();
  tab = await issueStoreTab();
  bound.app = tab.app;
  host = document.createElement("div");
  document.body.append(host);
  view = createRoot(host);
});
afterEach(async () => {
  await act(async () => view.unmount());
  tab.app.dispose();
  host.remove();
  vi.useRealTimers();
});

it("shows a sub-work item in the group of each of its assignees, whatever has become of him", async () => {
  // Ann is the project's member and Gil its guest; Leo left it.
  const profiles = ["Ann", "Gil", "Leo"].map((name) => membershipOf(name, {}, "ws"));
  await loadWorkspaceMembers(tab.nerve, tab.app.memberRoot, tab.workspace, profiles);
  const members = [projectMemberOf(tab.project, "Ann"), projectMemberOf(tab.project, "Gil", 5)];
  await loadProjectMembers(tab.nerve, tab.app.memberRoot, "A", members);
  const child = (id: string, ...names: string[]) => ({
    ...issueOf(id),
    parent_id: "parent",
    assignee_ids: names.map((name) => `u-${name}`),
  });
  const parent = issueDetailOf("parent");
  tab.nerve.respond = (call) => {
    if (call.path === "/api/v0/issues/parent/sub-issues")
      call.answer(
        json(200, { data: [child("anns", "Ann"), child("both", "Leo", "Ann"), child("gils", "Gil"), child("free")] })
      );
    if (call.path === "/api/v0/projects/A/states")
      call.answer(json(200, { data: [stateOf(tab.project, "Todo", "unstarted", 1, { id: "state" })] }));
    if (call.path === "/api/v0/issues/parent") call.answer(json(200, parent));
  };
  const { issue } = tab.app;
  issue.issues.acceptRead(parent, issue.captureRead());
  const { subIssues } = issue.issueDetail;
  const read = subIssues.fetchSubIssues("ws", "A", "parent");
  await vi.advanceTimersByTimeAsync(100);
  await read;
  subIssues.filters.getSubIssueFilters("parent");
  subIssues.filters.updateSubWorkItemFilters(EIssueFilterType.DISPLAY_FILTERS, { group_by: "assignees" }, "parent");
  await act(async () =>
    view.render(
      <StoreContext.Provider value={tab.app as never}>
        <SubIssuesListRoot
          workspaceSlug="ws"
          projectId="A"
          parentIssueId="parent"
          rootIssueId="parent"
          spacingLeft={6}
          canEdit
          openRowDialog={() => {}}
          subIssueOperations={{} as TSubIssueOperations}
          storeType={EIssuesStoreType.PROJECT}
        />
      </StoreContext.Provider>
    )
  );
  const groups = [...host.querySelectorAll("button[aria-expanded]")].map((header) => ({
    name: header.querySelector(".font-medium")!.textContent,
    items: [...document.getElementById(header.getAttribute("aria-controls")!)!.querySelectorAll("li")].map(
      (item) => item.textContent
    ),
  }));
  expect(groups).toEqual([
    { name: "Ann", items: ["anns", "both"] },
    { name: "Leo", items: ["both"] },
    { name: "Gil", items: ["gils"] },
    { name: "common.none", items: ["free"] },
  ]);
});
