// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Outlet, Route, Routes, useLocation, useNavigate, type NavigateFunction } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { WorkspaceMenuRoot } from "@/components/workspace/sidebar/workspace-menu-root";
import { FakeNerve, answered } from "@/lib/auth/fake-nerve";
import { StoreContext } from "@/lib/store-context";
import StoreWrapper from "@/lib/wrappers/store-wrapper";
import { favoriteOfTarget, loadFavorites } from "@/store/favorites/fake-favorites";
import { loadProjects, projectOf } from "@/store/project/fake-projects";
import { RootStore } from "@/store/root.store";
import { loadWorkspaces, workspaceOf } from "@/store/workspace/fake-workspaces";
import WorkspaceLayout from "./layout";

// The app's sidebar by the window's width, whatever the device. On a wide window it stands beside the page, as the user
// has it, which the storage keeps. On a narrow one it lies over the page: it is closed until opened there, and closes at
// a press on the page, not at one in it or in the extended sidebar beside it, and as another page is gone to from it;
// none of that is kept, and the user's own is back as the window gets wide. The wrapper of the app, the layout that shows
// the sidebars, the top navigation's workspace menu, the router and the stores are real, over a fake nerve; the window's
// size and the browser's name are the test's, and the command palette is left out.

vi.mock("@/lib/store-context", async () => ({
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "one" } }, publicClient: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "one" }) }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@/components/power-k/projects-app-provider", () => ({ ProjectsAppPowerKProvider: () => null }));
// the real one reads the browser's name once, as the app loads: here each test has its own browser
vi.mock("@/hooks/use-platform-os", () => ({
  usePlatformOS: () => ({ isMobile: /Android/.test(navigator.userAgent), platform: "" }),
}));
// the sidebar's list has no size here to scroll within
vi.mock("@atlaskit/pragmatic-drag-and-drop-auto-scroll/element", () => ({ autoScrollForElements: () => () => {} }));

const [acme, beta] = [workspaceOf("acme"), workspaceOf("beta")];
const web = projectOf("WEB", acme.id);
const [WIDE, NARROW] = [1280, 700];
const KEPT = "app_sidebar_collapsed";
const PHONE = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36";

let app: RootStore, host: HTMLDivElement, root: Root, navigate: NavigateFunction, address: string;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
/** Sets the window's size, and says so as a browser does. */
function size(width: number, height = 800) {
  Object.assign(window, { innerWidth: width, innerHeight: height });
  window.dispatchEvent(new Event("resize"));
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(Element.prototype, "getAnimations").mockReturnValue([]);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  localStorage.clear();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  app.dispose();
  size(1024, 768);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function App() {
  navigate = useNavigate();
  address = useLocation().pathname;
  return (
    <StoreWrapper>
      <WorkspaceMenuRoot />
      <Outlet />
    </StoreWrapper>
  );
}
type Opening = {
  /** The page of acme's it opens at. */
  path?: string;
  /** What the storage keeps of the sidebar. */
  kept?: "true" | "false";
  /** Whether the browser is a phone's. */
  phone?: boolean;
  /** Whether the caller has a project's pages in tabs on the page, not under it in the sidebar. */
  tabs?: boolean;
};
/** Opens the app in a window so wide, the caller with web in acme, a favorite of his too. */
async function open(width: number, { path = "/acme/drafts", kept, phone = false, tabs = false }: Opening = {}) {
  if (kept) localStorage.setItem(KEPT, kept);
  if (phone) vi.spyOn(Navigator.prototype, "userAgent", "get").mockReturnValue(PHONE);
  size(width);
  const nerve = new FakeNerve();
  app = new RootStore(nerve.client());
  await loadWorkspaces(nerve, app.workspaceRoot, [acme, beta]);
  await loadProjects(nerve, app.projectRoot.project, acme, [web]);
  await loadFavorites(nerve, app.favorites, [favoriteOfTarget("project", web.id, web.id)]);
  await answered(
    nerve,
    () => app.workspaceRoot.preferences.fetchPreferences(acme),
    ["GET", "/api/v0/me/workspaces/acme/preferences"],
    { navigation_control_preference: tabs ? "TABBED" : "ACCORDION", navigation_project_limit: 10 },
    "the caller's settings"
  );
  await act(async () =>
    root.render(
      <StoreContext.Provider value={app}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/:workspaceSlug" element={<App />}>
              <Route path="settings" element={null} />
              <Route element={<WorkspaceLayout />}>
                <Route index element={null} />
                <Route path="*" element={<button type="button">On the page</button>} />
              </Route>
            </Route>
          </Routes>
        </MemoryRouter>
      </StoreContext.Provider>
    )
  );
}
const resize = (width: number, height?: number) => act(async () => size(width, height));
/** Opens or closes the sidebar, as its buttons and its shortcut do. */
const toggle = () => act(async () => app.theme.toggleSidebar());
/** Which of the two sidebars are open. */
const shown = () => ({
  sidebar: !host.querySelector("#main-sidebar")!.hasAttribute("inert"),
  extended: app.theme.isExtendedProjectSidebarOpened === true,
});
const buttonNamed = (name: string) => host.querySelector<HTMLElement>(`button[aria-label="${name}"]`)!;
/** The first of the sidebar's controls of a kind that says text. */
const saying = (text: string, kind = "button, a") =>
  [...host.querySelectorAll<HTMLElement>(`#main-sidebar :is(${kind})`)].find(
    (control) => control.textContent === text
  )!;
const linkTo = (path: string) => host.querySelector<HTMLElement>(`#main-sidebar a[href="${path}"]`)!;
const press = (target: Element) =>
  act(async () => void target.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true })));
/** Clicks a control with no press before, as Enter on it does. */
const click = (control: HTMLElement) => act(async () => control.click());
const onThePage = () => host.querySelector("main button")!;
/** The other workspace's entry in the top navigation's menu, which it opens. */
async function betaInTheMenu() {
  await click(buttonNamed("aria_labels.projects_sidebar.open_workspace_switcher"));
  return document.getElementById(beta.id)!;
}

const pagesOfWeb = `/acme/projects/${web.id}`;
/** The ways to another page: from the sidebar, or from the top navigation's workspace menu. */
const WAYS: { to: string; at: string; tabs?: true; link: () => HTMLElement | Promise<HTMLElement> }[] = [
  { to: "a page of the workspace", at: "/acme/projects", link: () => linkTo("/acme/projects") },
  {
    to: "a favorite",
    at: `${pagesOfWeb}/issues`,
    link: async () => {
      await click(saying("favorites"));
      return saying(web.id);
    },
  },
  {
    to: "a project's page",
    at: `${pagesOfWeb}/cycles`,
    link: async () => {
      await click(saying(web.name));
      return linkTo(`${pagesOfWeb}/cycles`);
    },
  },
  { to: "a project, its pages in tabs", at: `${pagesOfWeb}/issues`, tabs: true, link: () => saying(web.name) },
  {
    to: "a project's archives, from its menu",
    at: `${pagesOfWeb}/archives/issues`,
    link: async () => {
      await click(buttonNamed("aria_labels.projects_sidebar.project_quick_actions"));
      return saying("archives", "[role=menuitem]");
    },
  },
  { to: "another workspace, from the workspace menu", at: "/beta", link: betaInTheMenu },
];

it("closes as the window gets narrow, and is open again as it gets wide", async () => {
  await open(768);
  expect(shown()).toMatchObject({ sidebar: true });
  await resize(767);
  expect(shown()).toMatchObject({ sidebar: false });
  await resize(768);
  expect(shown()).toMatchObject({ sidebar: true });
  expect(localStorage.getItem(KEPT)).toBeNull();
});

it("closed by the user on a wide window, is kept closed, and stays so as the window gets narrow and wide", async () => {
  await open(WIDE);
  await toggle();
  expect(localStorage.getItem(KEPT)).toBe("true");
  await resize(NARROW);
  expect(shown()).toMatchObject({ sidebar: false });
  await resize(WIDE);
  expect(shown()).toMatchObject({ sidebar: false });
  await toggle();
  expect(shown()).toMatchObject({ sidebar: true });
  expect(localStorage.getItem(KEPT)).toBe("false");
});

it("is closed as the app opens on a wide window, kept closed", async () => {
  await open(WIDE, { kept: "true" });
  expect(shown()).toMatchObject({ sidebar: false });
});

it.each([
  { kept: undefined, as: "open, nothing kept" },
  { kept: "false", as: "open, as kept" },
  { kept: "true", as: "closed, as kept" },
] as const)(
  "opened and closed on the narrow window the app opened in, is $as, once that gets wide",
  async ({ kept }) => {
    await open(NARROW, { kept });
    expect(shown()).toMatchObject({ sidebar: false });
    await toggle();
    expect(shown()).toMatchObject({ sidebar: true });
    await press(onThePage());
    expect(shown()).toMatchObject({ sidebar: false });
    await toggle();
    await resize(WIDE);
    expect(shown()).toMatchObject({ sidebar: kept !== "true" });
    await resize(NARROW);
    expect(shown()).toMatchObject({ sidebar: false });
    expect(localStorage.getItem(KEPT)).toBe(kept ?? null);
  }
);

it("stays open, opened on a narrow window, as that changes its size without getting wide", async () => {
  await open(NARROW);
  await toggle();
  // a phone's keyboard changes its height alone
  await resize(NARROW, 400);
  await resize(NARROW - 60);
  expect(shown()).toMatchObject({ sidebar: true });
});

it("closes, opened on a narrow window, at a press on the page, not at one in it or in the extended sidebar", async () => {
  await open(NARROW);
  await toggle();
  await act(async () => app.theme.toggleExtendedProjectSidebar(true));
  expect(shown()).toEqual({ sidebar: true, extended: true });
  await press(buttonNamed("aria_labels.projects_sidebar.project_navigation"));
  await press(host.querySelector('input[placeholder="search"]')!);
  expect(shown()).toEqual({ sidebar: true, extended: true });
  await press(onThePage());
  expect(shown()).toEqual({ sidebar: false, extended: false });
});

it("stays open on a wide window at a press on the page", async () => {
  await open(WIDE);
  await press(onThePage());
  expect(shown()).toMatchObject({ sidebar: true });
});

it.each(WAYS)("closes on a narrow window as one goes to $to", async ({ at, tabs, link }) => {
  await open(NARROW, { tabs });
  await toggle();
  await click(await link());
  expect(address).toBe(at);
  expect(shown()).toMatchObject({ sidebar: false });
  expect(localStorage.getItem(KEPT)).toBeNull();
});

it.each(WAYS)("stays as the user has it on a phone on its side, a wide window, as one goes to $to", async (way) => {
  await open(844, { phone: true, tabs: way.tabs });
  await click(await way.link());
  expect(address).toBe(way.at);
  expect(shown()).toMatchObject({ sidebar: true });
  expect(localStorage.getItem(KEPT)).toBeNull();
});

it.each([
  { on: "a narrow window", width: NARROW, phone: false, over: true },
  { on: "a phone", width: 390, phone: true, over: true },
  { on: "a wide window", width: WIDE, phone: false, over: false },
  { on: "a phone on its side", width: 844, phone: true, over: false },
])(
  "lies over the page or stands beside it by the window's width: on $on, over it: $over",
  async ({ width, phone, over }) => {
    await open(width, { phone });
    expect(host.querySelector("#main-sidebar")!.classList.contains("absolute")).toBe(over);
  }
);

it("is closed in a page gone to from the inbox, which has none, on a narrow window", async () => {
  await open(NARROW, { path: "/acme/notifications" });
  expect(host.querySelector("#main-sidebar")).toBeNull();
  await act(async () => navigate("/acme/drafts"));
  expect(shown()).toMatchObject({ sidebar: false });
});

it("keeps the user's own from a narrow window's on the settings too, which show no sidebar", async () => {
  await open(NARROW, { path: "/acme/settings" });
  await toggle();
  await click(await betaInTheMenu());
  expect(shown()).toMatchObject({ sidebar: false });
  expect(localStorage.getItem(KEPT)).toBeNull();
  await resize(WIDE);
  expect(shown()).toMatchObject({ sidebar: true });
});
