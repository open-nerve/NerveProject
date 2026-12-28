// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, type ComponentType, type ReactNode } from "react";
import { createMemoryRouter, RouterProvider, useParams } from "react-router";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import ArchivedLayout from "@/app/(all)/[workspaceSlug]/(projects)/projects/(detail)/[projectId]/archives/issues/(detail)/layout";
import ArchivedPage from "@/app/(all)/[workspaceSlug]/(projects)/projects/(detail)/[projectId]/archives/issues/(detail)/[archivedIssueId]/page";
import Layout from "@/app/(all)/[workspaceSlug]/(projects)/browse/[workItem]/layout";
import Page from "@/app/(all)/[workspaceSlug]/(projects)/browse/[workItem]/page";
import { clickSelection, issueSelectionTab } from "@/components/core/modals/fake-issue-selection";
import { json } from "@/lib/auth/fake-nerve";
import { issueDetailOf } from "@/store/issue/fake-issues";
import { accountOf } from "@/store/member/fake-users";
import { preferencesOf, stateOf } from "@/store/project/fake-projects";
import type { RootStore } from "@/store/root.store";
import { seedAccount } from "@/store/user/fake-account";

// Where a work item's own page, archived or not, has its properties, by the window's width: beside the work item on a
// wide one; on a narrow one, with no room beside it, within it, before its activity. Once at every width, the same
// ones, always there to be read and changed: nothing opens or closes them. Real pages, headers, body, properties and
// stores; the work item's text, widgets, reactions and history are absent, and its activity its title alone.

const bound = vi.hoisted(() => ({ app: undefined as RootStore | undefined }));
vi.mock("@/hooks/store/store-context", async () => ({
  get rootStore() {
    return bound.app;
  },
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "width" } }, publicClient: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "width" }) }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@/hooks/use-profile-image", () => import("@/lib/fake-profile-image"));
vi.mock("next-themes", () => ({ useTheme: () => ({ resolvedTheme: "light" }) }));
vi.mock("@/components/core/app-header", () => ({
  AppHeader: ({ header }: { header: ReactNode }) => <header>{header}</header>,
}));
vi.mock("@/components/breadcrumbs/common", () => ({ CommonProjectBreadcrumbs: () => null }));
vi.mock("@/components/breadcrumbs/project", () => ({ ProjectBreadcrumb: () => null }));
vi.mock("@/components/editor/rich-text/description-input", () => ({ DescriptionInput: () => null }));
vi.mock("../title-input", () => ({ IssueTitleInput: () => null }));
vi.mock("../issue-detail-widgets", () => ({ IssueDetailWidgets: () => null }));
vi.mock("./description-versions", () => ({ IssueDescriptionVersions: () => null }));
vi.mock("./reactions", () => ({ IssueReaction: () => null }));
vi.mock("./issue-activity", () => ({ IssueActivity: () => <h5>activity</h5> }));

type RouteProps = { params: Readonly<Record<string, string | undefined>> };
const routed = (Component: unknown) =>
  function Routed() {
    const Routes = Component as ComponentType<RouteProps>;
    return <Routes params={useParams()} />;
  };
let tab: Awaited<ReturnType<typeof issueSelectionTab>>;
let router: ReturnType<typeof createMemoryRouter>;
beforeEach(async () => {
  localStorage.clear();
  tab = await issueSelectionTab();
  bound.app = tab.app;
  await seedAccount(tab.nerve, tab.app.user, accountOf("alice"));
});
afterEach(async () => {
  await tab.close();
  router.dispose();
});

/** The window at a width and a height, which it tells the page of, as a browser does. */
const resize = (innerWidth: number, innerHeight = 800) =>
  act(async () => {
    vi.stubGlobal("innerWidth", innerWidth);
    vi.stubGlobal("innerHeight", innerHeight);
    window.dispatchEvent(new Event("resize"));
  });
const WORK_ITEM = { of: "a work item", path: "/ws/browse/A-1", archived_at: null };
const ARCHIVED = {
  of: "an archived work item",
  path: "/ws/projects/A/archives/issues/one",
  archived_at: "2026-10-30T00:00:00Z",
};
async function open({ path, archived_at }: { path: string; archived_at: string | null }) {
  const issue = { ...issueDetailOf("one"), archived_at };
  tab.nerve.respond = (call) => {
    if (/\/issues\/(one|A-1)$/.test(call.path))
      call.answer(json(200, call.method === "PATCH" ? { ...issue, ...(call.body as object) } : issue));
    else if (call.path === "/api/v0/projects/A") call.answer(json(200, tab.project));
    else if (call.path.startsWith("/api/v0/me/projects/")) call.answer(json(200, preferencesOf()));
    else if (call.path.endsWith("/states"))
      call.answer(json(200, { data: [stateOf(tab.project, "Done", "completed", 1, { id: "state" })] }));
    else call.answer(json(200, { data: [], next_cursor: null }));
  };
  router = createMemoryRouter(
    [
      {
        path: "/:workspaceSlug/browse/:workItem",
        Component: routed(Layout),
        children: [{ index: true, Component: routed(Page) }],
      },
      {
        path: "/:workspaceSlug/projects/:projectId/archives/issues/:archivedIssueId",
        Component: routed(ArchivedLayout),
        children: [{ index: true, Component: routed(ArchivedPage) }],
      },
      { path: "*", element: null },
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
/** The titles of the properties and of the activity, in the page's order: properties within the work item come first. */
const titles = () =>
  [...document.querySelectorAll("h5, h6")].filter((title) =>
    ["common.properties", "activity"].includes(title.textContent!)
  );
const parts = () => titles().map((title) => title.textContent);
const WITHIN = ["common.properties", "activity"];
const BESIDE = ["activity", "common.properties"];
/** The labels of the properties under their title. */
const labels = () => {
  return [...properties().children].map((row) => row.firstElementChild!.textContent);
};

it.each([WORK_ITEM, ARCHIVED])(
  "the page of $of has its properties once: within it on a narrow window, beside it on a wide one",
  async (at) => {
    await resize(700);
    await open(at);
    expect(parts()).toEqual(WITHIN);
    expect(document.querySelector('[aria-label="aria_labels.toggle_details"]'), "a button to show them").toBeNull();
    const within = labels();
    expect(within).toContain("common.priority");

    // a phone's keyboard, its address bar
    await resize(700, 400);
    expect(parts()).toEqual(WITHIN);
    await resize(768);
    expect(parts()).toEqual(BESIDE);
    expect(labels()).toEqual(within);
    await resize(767);
    expect(parts()).toEqual(WITHIN);
  }
);

/** The properties under their title, each with its label. */
const properties = () => titles().find((title) => title.textContent === "common.properties")!.nextElementSibling!;
const WIDTHS = [
  { width: 390, at: WITHIN },
  { width: 1280, at: BESIDE },
];
it.each(WIDTHS)("takes a change of a property at $width px", async ({ width, at }) => {
  await resize(width);
  await open(WORK_ITEM);
  expect(parts()).toEqual(at);
  const row = properties().children[labels().indexOf("common.priority")]!;
  await act(async () => row.querySelector("button")!.click());
  await clickSelection('[role="option"]');
  expect(tab.nerve.calls.filter((call) => call.method === "PATCH").map((call) => [call.path, call.body])).toEqual([
    ["/api/v0/issues/one", { priority: "urgent" }],
  ]);
});

it.each(WIDTHS)("takes no change of an archived work item's properties at $width px", async ({ width, at }) => {
  await resize(width);
  await open(ARCHIVED);
  expect(parts()).toEqual(at);
  const controls = [...properties().querySelectorAll<HTMLButtonElement>("button")];
  expect(controls.length).toBeGreaterThan(0);
  expect(controls.filter((control) => !control.disabled).map((control) => control.outerHTML.slice(0, 200))).toEqual([]);
});
