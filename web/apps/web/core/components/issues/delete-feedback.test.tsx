// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, type ComponentType, type ReactNode } from "react";
import { createMemoryRouter, RouterProvider, useParams } from "react-router";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import Layout from "@/app/(all)/[workspaceSlug]/(projects)/browse/[workItem]/layout";
import Page from "@/app/(all)/[workspaceSlug]/(projects)/browse/[workItem]/page";
import { issueSelectionTab } from "@/components/core/modals/fake-issue-selection";
import { json, noContent } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { toasts } from "@/lib/fake-toast";
import { issueDetailOf } from "@/store/issue/fake-issues";
import { accountOf } from "@/store/member/fake-users";
import { preferencesOf, stateOf } from "@/store/project/fake-projects";
import type { RootStore } from "@/store/root.store";
import { seedAccount } from "@/store/user/fake-account";
import { IssuePeekOverview } from "./peek-overview";
import { openIssuePeek } from "./peek-overview/selection";

// A work item deleted from its own page, from its preview or from its parent's sub-work items: nerve's confirmation
// takes off what the deletion was asked from, its confirmation dialog with it, and the page still says it was
// deleted. Real pages, menus, dialogs and stores; the texts, properties and activity of a work item, which take no
// part in it, are absent, its own page showing its sub-work items alone.

const session = vi.hoisted(() => ({ loginId: "one" }));
const bound = vi.hoisted(() => ({ app: undefined as RootStore | undefined }));
vi.mock("@/hooks/store/store-context", async () => ({
  get rootStore() {
    return bound.app;
  },
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: session }, publicClient: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "one" }) }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("next-themes", () => ({ useTheme: () => ({ resolvedTheme: "light" }) }));
vi.mock("@/components/core/app-header", () => ({
  AppHeader: ({ header }: { header: ReactNode }) => <header>{header}</header>,
}));
vi.mock("@/components/breadcrumbs/common", () => ({ CommonProjectBreadcrumbs: () => null }));
vi.mock("./issue-detail/sidebar", () => ({ IssueDetailsSidebar: () => null }));
vi.mock("./issue-detail/issue-activity", () => ({ IssueActivity: () => null }));
vi.mock("./issue-detail-widgets", () => ({ IssueDetailWidgets: () => null }));
vi.mock("./peek-overview/issue-detail", () => ({ PeekOverviewIssueDetails: () => null }));
vi.mock("./peek-overview/properties", () => ({ PeekOverviewProperties: () => null }));
vi.mock("./issue-detail/main-content", async () => {
  const { SubIssuesCollapsibleContent } = await import("./issue-detail-widgets/sub-issues/content");
  return {
    IssueMainContent: (page: { workspaceSlug: string; projectId: string; issueId: string }) => (
      <SubIssuesCollapsibleContent {...page} parentIssueId={page.issueId} disabled={false} />
    ),
  };
});

type RouteProps = { params: Readonly<Record<string, string | undefined>> };
const routed = (Component: unknown) =>
  function Routed() {
    const Routes = Component as ComponentType<RouteProps>;
    return <Routes params={useParams()} />;
  };
let tab: Awaited<ReturnType<typeof issueSelectionTab>>;
let router: ReturnType<typeof createMemoryRouter>;
beforeEach(async () => {
  session.loginId = "one";
  toasts.length = 0;
  tab = await issueSelectionTab();
  bound.app = tab.app;
  await seedAccount(tab.nerve, tab.app.user, accountOf("alice"));
  // alice's work items, the parent of A-1 and its child
  const items = new Map(
    [
      { ...issueDetailOf("one"), name: "Parent", sub_issues_count: 1 },
      { ...issueDetailOf("child"), name: "Child", parent_id: "one", sequence_id: 2 },
    ].map((item) => [item.id, { ...item, created_by_id: "u-alice" }])
  );
  tab.nerve.respond = (call) => {
    const id = /\/issues\/(one|child|A-1)$/.exec(call.path)?.[1]?.replace("A-1", "one");
    if (id && call.method === "DELETE") items.delete(id);
    else if (call.method !== "GET") return;
    else if (id) call.answer(json(200, items.get(id)));
    else if (call.path === "/api/v0/projects/A") call.answer(json(200, tab.project));
    else if (call.path.startsWith("/api/v0/me/projects/")) call.answer(json(200, preferencesOf()));
    else if (call.path.endsWith("/states"))
      call.answer(json(200, { data: [stateOf(tab.project, "Done", "completed", 1, { id: "state" })] }));
    else if (call.path === "/api/v0/issues/one/sub-issues")
      call.answer(json(200, { data: [...items.values()].filter((item) => item.parent_id === "one") }));
    else call.answer(json(200, { data: [], next_cursor: null }));
  };
});
afterEach(async () => {
  await tab.close();
  router.dispose();
});

async function open(path: string) {
  router = createMemoryRouter(
    [
      {
        path: "/:workspaceSlug/browse/:workItem",
        Component: routed(Layout),
        children: [{ index: true, Component: routed(Page) }],
      },
      { path: "/:workspaceSlug/projects/:projectId/issues", element: <IssuePeekOverview hostScope="list" /> },
    ],
    { initialEntries: [path] }
  );
  await tab.render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <RouterProvider router={router} />
    </SWRConfig>
  );
  await act(async () => vi.advanceTimersByTimeAsync(300));
}
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"][aria-modal="true"]');
/** Asks for the deletion in the menu named, by its entry, and confirms it; gives nerve's request of it. */
async function deletion(menu: string, entry: string) {
  const button = document.querySelector<HTMLButtonElement>(`button[aria-label="${menu}"]`)!;
  await act(async () => {
    button.focus();
    button.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    await vi.advanceTimersByTimeAsync(50);
  });
  const item = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
    (node) => node.textContent === entry && !node.closest("[inert]")
  )!;
  await act(async () => item.click());
  const confirm = [...dialog()!.querySelectorAll("button")].find((node) => node.textContent === "delete")!;
  await act(async () => confirm.click());
  const sent = () => tab.nerve.calls.filter((call) => call.method === "DELETE");
  await until(() => sent().length === 1, "the deletion");
  return sent()[0]!;
}

const places = [
  {
    from: "its own page",
    open: () => open("/ws/browse/A-1"),
    menu: "common.options: Parent",
    entry: "common.actions.delete",
    deleted: "one",
    lands: "/ws/projects/A/issues",
  },
  {
    from: "its preview",
    open: async () => {
      await open("/ws/projects/A/issues");
      await act(async () => {
        openIssuePeek(
          tab.app.issue.issueDetail,
          { workspaceSlug: "ws", projectId: "A", issueId: "one" },
          document.activeElement as HTMLElement
        );
        await vi.advanceTimersByTimeAsync(300);
      });
    },
    menu: "common.options: Parent",
    entry: "common.actions.delete",
    deleted: "one",
    lands: "/ws/projects/A/issues",
  },
  {
    from: "its parent's sub-work items",
    open: () => open("/ws/browse/A-1"),
    menu: "common.item_options",
    entry: "issue.delete.label",
    deleted: "child",
    lands: "/ws/browse/A-1",
  },
];
it.each(places)("says a work item was deleted from $from, and ends its dialog", async (place) => {
  await place.open();
  const sent = await deletion(place.menu, place.entry);
  expect(sent.path).toBe(`/api/v0/issues/${place.deleted}`);
  expect(toasts).toEqual([]);
  await act(async () => {
    sent.answer(noContent());
    await vi.advanceTimersByTimeAsync(300);
  });
  expect(toasts).toEqual([{ type: "success", title: "common.success", message: "entity.delete.success" }]);
  expect(dialog()).toBeNull();
  expect(document.body.textContent).not.toContain(place.deleted === "child" ? "Child" : "Parent");
  expect(router.state.location.pathname).toBe(place.lands);
});

it("leaves nothing of the preview a work item was deleted from, not its empty panel either", async () => {
  await places[1]!.open();
  const page = document.body.firstElementChild!;
  expect(page.innerHTML).not.toBe("");
  const sent = await deletion(places[1]!.menu, places[1]!.entry);
  await act(async () => {
    sent.answer(noContent());
    await vi.advanceTimersByTimeAsync(300);
  });
  expect(page.innerHTML).toBe("");
  expect(tab.app.issue.issueDetail.peekIssue).toBeUndefined();
});

it.each(places)("says nothing of it deleted from $from once the tab is another account's", async (place) => {
  await place.open();
  const sent = await deletion(place.menu, place.entry);
  session.loginId = "two";
  await act(async () => {
    sent.answer(noContent());
    await vi.advanceTimersByTimeAsync(300);
  });
  expect(toasts).toEqual([]);
});
