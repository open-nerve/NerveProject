// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, type ComponentType, type ReactNode } from "react";
import { createMemoryRouter, RouterProvider, useParams } from "react-router";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from "vitest";
import ArchivedLayout from "@/app/(all)/[workspaceSlug]/(projects)/projects/(detail)/[projectId]/archives/issues/(detail)/layout";
import ArchivedPage from "@/app/(all)/[workspaceSlug]/(projects)/projects/(detail)/[projectId]/archives/issues/(detail)/[archivedIssueId]/page";
import Layout from "@/app/(all)/[workspaceSlug]/(projects)/browse/[workItem]/layout";
import Page from "@/app/(all)/[workspaceSlug]/(projects)/browse/[workItem]/page";
import { issueSelectionTab } from "@/components/core/modals/fake-issue-selection";
import { json } from "@/lib/auth/fake-nerve";
import { issueDetailOf } from "@/store/issue/fake-issues";
import { accountOf } from "@/store/member/fake-users";
import { preferencesOf, stateOf } from "@/store/project/fake-projects";
import type { RootStore } from "@/store/root.store";
import { seedAccount } from "@/store/user/fake-account";

// The sidebar of a work item's own page, archived or not, by the window's width: beside the work item on a wide one;
// on a narrow one it covers the work item, so it is closed until the header's button opens it, and stays as the
// caller has it while the window changes without crossing that width (a phone's keyboard, its address bar). Real
// pages, headers and stores; the work item's text, activity and widgets, which are not its sidebar's, are absent but
// for a menu, as their rows have.

const bound = vi.hoisted(() => ({ app: undefined as RootStore | undefined }));
vi.mock("@/lib/store-context", async () => ({
  get rootStore() {
    return bound.app;
  },
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "width" } }, publicClient: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "width" }) }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("next-themes", () => ({ useTheme: () => ({ resolvedTheme: "light" }) }));
vi.mock("@/components/core/app-header", () => ({
  AppHeader: ({ header }: { header: ReactNode }) => <header>{header}</header>,
}));
vi.mock("@/components/breadcrumbs/common", () => ({ CommonProjectBreadcrumbs: () => null }));
vi.mock("@/components/breadcrumbs/project", () => ({ ProjectBreadcrumb: () => null }));
vi.mock("./main-content", async () => {
  const { CustomMenu } = await import("@nerve/ui");
  return {
    IssueMainContent: () => (
      <main>
        <CustomMenu ellipsis ariaLabel="row's menu">
          <CustomMenu.MenuItem onClick={() => {}}>Edit</CustomMenu.MenuItem>
        </CustomMenu>
      </main>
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
async function open(path: string, archived_at: string | null) {
  tab.nerve.respond = (call) => {
    if (/\/issues\/(one|A-1)$/.test(call.path)) call.answer(json(200, { ...issueDetailOf("one"), archived_at }));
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
const sidebar = () =>
  [...document.querySelectorAll("h5")]
    .find((title) => title.textContent === "common.properties")!
    .closest<HTMLElement>(".fixed")!;
/** Whether the page shows the sidebar: closed, it is not displayed, so neither Tab nor a screen reader goes into it. */
const isOpen = () => getComputedStyle(sidebar()).display !== "none";
const button = () =>
  document.querySelector<HTMLButtonElement>('header button[aria-label="aria_labels.toggle_details"]');
const press = () => act(async () => button()!.click());

it.each([
  { of: "a work item", path: "/ws/browse/A-1", archived_at: null },
  { of: "an archived work item", path: "/ws/projects/A/archives/issues/one", archived_at: "2026-10-30T00:00:00Z" },
])(
  "the page of $of: its sidebar beside it on a wide window, and by its header's button on a narrow one",
  async (at) => {
    await resize(700);
    await open(at.path, at.archived_at);
    expect(isOpen()).toBe(false);
    expect(button()?.className).toContain("md:hidden");
    expect(button()?.getAttribute("aria-pressed")).toBe("false");

    await press();
    expect(isOpen()).toBe(true);
    expect(button()?.getAttribute("aria-pressed")).toBe("true");
    // the window changes, still narrow
    await resize(700, 400);
    await resize(500);
    expect(isOpen()).toBe(true);
    await press();
    expect(isOpen()).toBe(false);
    await resize(700);
    expect(isOpen()).toBe(false);

    // wide: beside the work item; narrow again: closed
    await resize(768);
    expect(isOpen()).toBe(true);
    await resize(767);
    expect(isOpen()).toBe(false);
  }
);

it("beside the work item from the start on a wide window, whatever a narrow one left", async () => {
  await resize(700);
  await open("/ws/browse/A-1", null);
  expect(isOpen()).toBe(false);
  await act(async () => router.navigate("/elsewhere"));
  await resize(1280);
  await act(async () => router.navigate("/ws/browse/A-1"));
  await act(async () => vi.advanceTimersByTimeAsync(300));
  expect(isOpen()).toBe(true);
});

/** The menu open on the page; a closed context menu stays on it, inert. */
const menu = () => document.querySelector('[role="menu"]:not([inert] *)');
// An open menu makes the rest of the page inert, and as it closes gives each part the inert it found on it.
it("takes the pointer and the keyboard once a menu of the work item, open while the window widened, is closed", async () => {
  // oxlint-disable-next-line no-extend-native -- a browser's property of the attribute, which jsdom does not have
  Object.defineProperty(HTMLElement.prototype, "inert", {
    configurable: true,
    get(this: HTMLElement) {
      return this.hasAttribute("inert");
    },
    set(this: HTMLElement, inert: boolean) {
      this.toggleAttribute("inert", inert);
    },
  });
  onTestFinished(() => void Reflect.deleteProperty(HTMLElement.prototype, "inert"));
  await resize(700);
  await open("/ws/browse/A-1", null);
  await act(async () => document.querySelector<HTMLButtonElement>(`main button[aria-label="row's menu"]`)!.click());
  await act(async () => vi.advanceTimersByTimeAsync(100));
  expect(menu()).not.toBeNull();
  await resize(1280);
  await act(async () => {
    document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await vi.advanceTimersByTimeAsync(100);
  });
  expect(menu()).toBeNull();
  expect(sidebar().closest("[inert]")).toBeNull();
  expect(isOpen()).toBe(true);
});
