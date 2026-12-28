// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { MemoryRouter } from "react-router";
import { SWRConfig, type SWRConfiguration } from "swr";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { button, draw, host, settle, takeDown } from "@/lib/fake-dom";
import { StoreContext } from "@/hooks/store/store-context";
import { draftOf } from "@/store/issue/fake-issues";
import { issueStoreTab } from "@/store/issue/fake-issue-tab";
import { loadWorkspaces, workspaceOf } from "@/store/workspace/fake-workspaces";
import { json, problem } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { WorkspaceDraftHeader } from "@/app/(all)/[workspaceSlug]/(projects)/drafts/header";
import { WorkspaceDraftIssuesRoot } from "./root";
import { WorkspaceDraftEmptyState } from "./empty-state";

const bound = vi.hoisted(() => ({ route: { workspaceSlug: "other" } }));
vi.mock("react-router", async (original) => ({
  ...(await original<typeof import("react-router")>()),
  useParams: () => bound.route,
}));
// Real form/row commands are covered by draft.test; this consumer checks route permissions and list ownership.
vi.mock("@/components/issues/issue-modal/modal", () => ({ CreateUpdateIssueModal: () => null }));
vi.mock("./draft-issue-block", () => ({
  DraftIssueBlock: ({ issueId, workspaceSlug }: { issueId: string; workspaceSlug: string }) => (
    <div>
      {workspaceSlug}:{issueId}
    </div>
  ),
}));
let tab: Awaited<ReturnType<typeof issueStoreTab>>;
let config: SWRConfiguration;
beforeEach(async () => {
  vi.useFakeTimers();
  tab = await issueStoreTab();
  bound.route = { workspaceSlug: "other" };
  config = { provider: () => new Map(), dedupingInterval: 0 };
});
afterEach(async () => {
  await takeDown();
  tab.app.dispose();
});
async function roles(role: 5 | 15) {
  await loadWorkspaces(tab.nerve, tab.app.workspaceRoot, [
    { ...tab.workspace, role: role === 5 ? 15 : 5 },
    { ...workspaceOf("other"), role },
  ]);
  tab.nerve.calls.length = 0;
}
const render = (empty = false) =>
  draw(
    <MemoryRouter>
      <SWRConfig value={config}>
        <StoreContext.Provider value={tab.app}>
          <section aria-label="draft header">
            <WorkspaceDraftHeader />
          </section>
          {empty ? (
            <WorkspaceDraftEmptyState workspaceSlug="other" />
          ) : (
            <WorkspaceDraftIssuesRoot workspaceSlug="other" />
          )}
        </StoreContext.Provider>
      </SWRConfig>
    </MemoryRouter>
  );
it.each([5, 15] as const)(
  "draft header and empty actions use route membership before the router effect (%s)",
  async (role) => {
    await roles(role);
    await render(true);
    expect(button("workspace_draft_issues.draft_an_issue").disabled).toBe(role === 5);
    expect(button("workspace_empty_state.drafts.cta_primary").disabled).toBe(role === 5);
    expect(tab.app.router.workspaceSlug).toBe("ws");
    expect(tab.nerve.calls).toHaveLength(0);
  }
);
it("personal pagination uses response total, keeps its rows on refusal and retries only a list read", async () => {
  await roles(15);
  await render();
  // the drafts' reads: the page reads the workspace's label catalog besides, once (catalog.test.tsx)
  const reads = () => tab.nerve.calls.filter((call) => call.path !== "/api/v0/workspaces/other/labels");
  await act(async () => until(() => reads().length === 1, "route draft list"));
  expect(reads()[0]).toMatchObject({ method: "GET", path: "/api/v0/workspaces/other/drafts", query: {} });
  const first = { ...draftOf("first", "id-other"), project_id: null };
  const second = { ...draftOf("second", "id-other"), project_id: null };
  await act(async () => reads()[0]!.answer(json(200, { data: [first], total: 123, next_cursor: "opaque" })));
  expect(host.querySelector('[aria-label="draft header"]')!.textContent).toContain("123");
  expect(host.textContent).toContain("other:first");
  await act(async () => button("common.load_more ↓").click());
  await act(async () => until(() => reads().length === 2, "next draft page"));
  expect(reads()[1]).toMatchObject({
    method: "GET",
    path: "/api/v0/workspaces/other/drafts",
    query: { cursor: "opaque" },
  });
  // it takes no other press meanwhile, and is not disabled, which would cost it the focus
  const more = button("common.load_more ↓");
  expect([more.disabled, more.getAttribute("aria-disabled")]).toEqual([false, "true"]);
  await act(async () => more.click());
  await settle();
  expect(reads()).toHaveLength(2);
  await act(async () => reads()[1]!.answer(problem(500, "unavailable")));
  expect(host.querySelector('[role="alert"]')).not.toBeNull();
  expect(host.textContent).toContain("other:first");
  await act(async () => host.querySelector<HTMLButtonElement>('[role="alert"] button')!.click());
  await act(async () => until(() => reads().length === 3, "retry read"));
  expect(reads()[2]).toMatchObject({ method: "GET", path: "/api/v0/workspaces/other/drafts", query: {} });
  await act(async () => reads()[2]!.answer(json(200, { data: [second], total: 1, next_cursor: null })));
  expect(host.textContent).toContain("other:second");
  expect(host.textContent).not.toContain("other:first");
  expect(host.querySelector('[role="alert"]')).toBeNull();
  expect(reads().every((call) => call.method === "GET" && call.path.endsWith("/drafts"))).toBe(true);
});
it("workspace guests do not fetch personal drafts even while the router still names a member workspace", async () => {
  await roles(5);
  await render();
  expect(host.textContent).toContain("you_do_not_have_the_permission_to_access_this_page");
  expect(host.textContent).not.toContain("other:");
  expect(tab.nerve.calls).toHaveLength(0);
  expect(button("workspace_draft_issues.draft_an_issue").disabled).toBe(true);
});
