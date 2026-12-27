// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  MemoryRouter,
  Outlet,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
  type NavigateFunction,
} from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HeaderWithSidebarToggle } from "@/components/common/header-with-sidebar-toggle";
import { SettingsContentWrapper } from "@/components/settings/content-wrapper";
import { WorkspaceContentWrapper } from "@/components/workspace/content-wrapper";
import useKeypress from "@/hooks/use-keypress";
import usePeekOverviewOutsideClickDetector from "@/hooks/use-peek-overview-outside-click";
import { FakeNerve, answered } from "@/lib/auth/fake-nerve";
import { StoreContext } from "@/hooks/store/store-context";
import StoreWrapper from "@/layouts/wrappers/store-wrapper";
import { favoriteOfTarget, loadFavorites } from "@/store/favorites/fake-favorites";
import { loadProjects, projectOf } from "@/store/project/fake-projects";
import { RootStore } from "@/store/root.store";
import { loadWorkspaces, workspaceOf } from "@/store/workspace/fake-workspaces";
import SettingsLayout from "../(settings)/layout";
import WorkspaceLayout from "./layout";

// The app's sidebar by the window's width, whatever the device. On a wide window it stands beside the page, as the user
// has it, which the storage keeps. On a narrow one it lies over the page, a scrim between them: it is closed until opened
// there, and closes at a press on the scrim, at an Escape that is nothing else's, and as another page is gone to; none
// of that is kept, and the user's own is back as the window gets wide. The wrapper of the app, the layout that shows
// the sidebars and the settings' one, which has none, the header's toggle, the top navigation, the command palette and
// its shortcuts, the router and the stores are real, over a fake nerve; the window's size and the browser's name are the
// test's. What lies over what is the browser's to say, not this file's, but what raises the top navigation is read here.

vi.mock("@/hooks/store/store-context", async () => ({
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "one" } }, publicClient: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "one" }) }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
// the real one reads the browser's name once, as the app loads: here each test has its own browser
vi.mock("@/hooks/use-platform-os", () => ({
  usePlatformOS: () => ({ isMobile: /Android/.test(navigator.userAgent), platform: "" }),
}));
// nothing has a size here to scroll within: what scrolls as something is dragged is kept
const scrolling = vi.hoisted(() => new Map<Element, (dragged: { source: { data: object } }) => boolean>());
vi.mock("@atlaskit/pragmatic-drag-and-drop-auto-scroll/element", () => ({
  autoScrollForElements: ({ element, canScroll }: { element: Element; canScroll: () => boolean }) => {
    scrolling.set(element, canScroll);
    return () => scrolling.delete(element);
  },
}));

const [acme, beta] = [workspaceOf("acme"), workspaceOf("beta")];
const web = projectOf("WEB", acme.id, { name: "Storefront" });
const docs = projectOf("DOCS", acme.id, { name: "Handbook" });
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
  // jsdom scrolls nothing: the palette's list asks for it
  Object.assign(Element.prototype, { scrollIntoView: () => {} });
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
      {/* keyed as the app keys it: another workspace has its layout, and its sidebar, mounted anew */}
      <WorkspaceContentWrapper key={useParams().workspaceSlug}>
        <Outlet />
      </WorkspaceContentWrapper>
    </StoreWrapper>
  );
}
/** Something open on the page that closes at a press outside it and at Escape, by the hooks of a work item's peek. */
function Peek() {
  const [isOpen, setIsOpen] = useState(true);
  const ref = useRef<HTMLDivElement>(null);
  usePeekOverviewOutsideClickDetector(ref, () => setIsOpen(false), "crash", ["main-sidebar"]);
  useKeypress("Escape", (event) => !event.defaultPrevented && setIsOpen(false));
  return isOpen && <div ref={ref} data-peek />;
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
  /** Whether the caller has docs too, and one project at most in the sidebar: the extended one has the rest. */
  more?: boolean;
};
/** Opens the app in a window so wide, the caller with web in acme, a favorite of his too. */
async function open(
  width: number,
  { path = "/acme/drafts", kept, phone = false, tabs = false, more = false }: Opening = {}
) {
  if (kept) localStorage.setItem(KEPT, kept);
  if (phone) vi.spyOn(Navigator.prototype, "userAgent", "get").mockReturnValue(PHONE);
  size(width);
  const nerve = new FakeNerve();
  app = new RootStore(nerve.client());
  await loadWorkspaces(nerve, app.workspaceRoot, [acme, beta]);
  await loadProjects(nerve, app.projectRoot.project, acme, more ? [web, docs] : [web]);
  await loadFavorites(nerve, app.favorites, [favoriteOfTarget("project", web.id, web.id)]);
  await answered(
    nerve,
    () => app.workspaceRoot.preferences.fetchPreferences(acme),
    ["GET", "/api/v0/me/workspaces/acme/preferences"],
    { navigation_control_preference: tabs ? "TABBED" : "ACCORDION", navigation_project_limit: more ? 1 : 10 },
    "the caller's settings"
  );
  await act(async () =>
    root.render(
      <StoreContext.Provider value={app}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/:workspaceSlug" element={<App />}>
              <Route element={<SettingsLayout />}>
                <Route
                  path="settings"
                  element={<SettingsContentWrapper header="General">The settings</SettingsContentWrapper>}
                />
              </Route>
              <Route element={<WorkspaceLayout />}>
                <Route index element={null} />
                <Route
                  path="*"
                  element={
                    <>
                      <HeaderWithSidebarToggle header="Drafts" />
                      <button type="button">On the page</button>
                      <Peek />
                    </>
                  }
                />
              </Route>
            </Route>
          </Routes>
        </MemoryRouter>
      </StoreContext.Provider>
    )
  );
}
const resize = (width: number, height?: number) => act(async () => size(width, height));
/** Presses a key on the page. */
const key = (name: string, held: KeyboardEventInit = {}) =>
  act(async () => {
    const event = { key: name, code: `Key${name.toUpperCase()}`, bubbles: true, cancelable: true, ...held };
    document.body.dispatchEvent(new KeyboardEvent("keydown", event));
  });
/** Presses the shortcut that opens and closes the sidebar. */
const toggle = () => key("b", { ctrlKey: true });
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
/** The button between the open sidebar and the page. */
const scrim = () => buttonNamed("aria_labels.app_sidebar.close");
/** Presses the scrim as a pointer does. */
async function pressScrim() {
  await press(scrim());
  await click(scrim());
}
const onThePage = () =>
  [...host.querySelectorAll<HTMLElement>("main button")].find(({ textContent }) => textContent === "On the page")!;
const peek = () => host.querySelector("[data-peek]");
/** The toggle that shows while the sidebar is closed. */
const headersToggle = () => host.querySelector<HTMLElement>("main [data-sidebar-toggle]");
const namingFolder = () => host.querySelector("#main-sidebar form input");
const extendedSearch = () => host.querySelector<HTMLInputElement>('input[placeholder="search"]')!;
/** Lets the focus go where it does as something opens or closes. */
const settled = () => act(async () => void (await vi.advanceTimersByTimeAsync(1_000)));
/** Presses Escape where the focus is. */
async function escape(init: KeyboardEventInit = {}) {
  const event = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true, ...init });
  await act(async () => void document.activeElement!.dispatchEvent(event));
  await settled();
}
/** Opens the top navigation's search, as a press on its field does. */
async function openSearch() {
  const search = host.querySelector<HTMLElement>('input[aria-label="power_k.search_commands"]')!;
  await press(search);
  await act(async () => search.focus());
}
const topNavigation = () => host.querySelector('[class*="z-[27]"]')!;
/** Opens the top navigation's menu at a place among its three. */
const openTopMenu = (at: number) =>
  click(topNavigation().querySelectorAll<HTMLElement>("button[aria-haspopup=menu]")[at]!);
/** What raises the top navigation above the scrim: the first in it of what its class looks for. */
function raisedBy() {
  const [, mark] = /(?:^| )has-\[(\S+)\]:z-\[29\]/.exec(topNavigation().className)!;
  return topNavigation().querySelector(mark!);
}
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

it("is all that is kept of the sidebars, but its width once it is dragged: not whether its list of projects, the extended one or a profile's is open", async () => {
  await open(WIDE);
  const list = () => saying("projects", "button");
  const isListOpen = () => list().getAttribute("aria-expanded");
  const seen = [isListOpen()];
  await click(list());
  seen.push(isListOpen());
  // the projects' pages open it
  await act(async () => navigate("/acme/projects"));
  seen.push(isListOpen());
  expect(seen).toEqual(["true", "false", "true"]);
  await toggle();
  const { theme } = app;
  const toggleBoth = async () => {
    await act(async () => {
      theme.toggleExtendedProjectSidebar();
      theme.toggleProfileSidebar();
    });
    return [theme.isExtendedProjectSidebarOpened, theme.profileSidebarCollapsed];
  };
  expect([await toggleBoth(), await toggleBoth()]).toEqual([
    [true, true],
    [false, false],
  ]);
  expect(Object.keys(localStorage)).toEqual([KEPT]);
});

it("is as wide as it is dragged, and kept so once it is let go of, not at every move of the pointer", async () => {
  await open(WIDE);
  const written = vi.spyOn(Storage.prototype, "setItem");
  const handle = host.querySelector("#main-sidebar [role=separator]")!;
  const point = (on: EventTarget, type: string, clientX: number) =>
    act(async () => void on.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX })));
  const sidebar = host.querySelector<HTMLElement>("#main-sidebar")!;
  const from = Number.parseInt(sidebar.style.width, 10);
  await point(handle, "mousedown", 100);
  for (const at of [110, 120, 130]) {
    // oxlint-disable-next-line no-await-in-loop -- the pointer is moved on from where it was
    await point(document, "mousemove", at);
    expect(sidebar.style.width).toBe(`${from + at - 100}px`);
  }
  expect(written).not.toHaveBeenCalled();
  await point(document, "mouseup", 130);
  expect(written.mock.calls).toEqual([["sidebarWidth", String(from + 30)]]);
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
    await pressScrim();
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

it("closes on a narrow window, the extended one with it, at a press on the scrim behind them, not at one in either", async () => {
  await open(NARROW);
  await toggle();
  await act(async () => app.theme.toggleExtendedProjectSidebar(true));
  await press(buttonNamed("aria_labels.projects_sidebar.project_navigation"));
  await press(extendedSearch());
  expect(shown()).toEqual({ sidebar: true, extended: true });
  // no stop of Tab's, and drawn under both sidebars, which come after it
  expect(scrim().tabIndex).toBe(-1);
  for (const over of ["#main-sidebar", "#extended-project-sidebar"])
    expect(scrim().compareDocumentPosition(host.querySelector(over)!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  await pressScrim();
  expect(shown()).toEqual({ sidebar: false, extended: false });
  expect(scrim()).toBeNull();
  await settled();
  expect(document.activeElement).toBe(headersToggle());
  expect(headersToggle()).not.toBeNull();
});

it("opens the extended one by a button that closes it too, each with an id of its own", async () => {
  await open(WIDE, { more: true });
  const button = saying("sidebar.more_projects", "button");
  await press(button);
  await click(button);
  expect(shown()).toEqual({ sidebar: true, extended: true });
  const ids = [...host.querySelectorAll("[id]")].map(({ id }) => id);
  expect(ids).toEqual([...new Set(ids)]);
  // the press is the button's, not one outside that closes it for the click to open again
  await press(button);
  await click(button);
  expect(shown()).toEqual({ sidebar: true, extended: false });
});

it.each([
  { query: "store", found: [web] },
  { query: "HAND", found: [docs] },
  { query: "web", found: [web] },
  { query: "Docs", found: [docs] },
  { query: "o", found: [web, docs] },
])("finds a project in the extended one by its name or its identifier, whatever the case: $query", async (row) => {
  await open(WIDE, { more: true });
  await act(async () => app.theme.toggleExtendedProjectSidebar(true));
  const search = extendedSearch();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(search, row.query);
    search.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const controls = [...search.closest("[id]")!.querySelectorAll("a, button")];
  const names = new Set(controls.map((control) => control.textContent));
  expect([web, docs].filter(({ name }) => names.has(name))).toEqual(row.found);
});

it("scrolls the list a project is dragged in, near its edges: the sidebar's own scroll area, and the extended one's", async () => {
  await open(WIDE, { more: true });
  await act(async () => app.theme.toggleExtendedProjectSidebar(true));
  const scrolls = (dragged: object) =>
    [...scrolling].filter(([, canScroll]) => canScroll({ source: { data: dragged } }));
  const lists = scrolls({ dragInstanceId: "PROJECTS" }).map(([element]) => element);
  expect(lists.map((list) => list.closest("[id]")!.id)).toEqual(["main-sidebar", "extended-project-sidebar"]);
  for (const list of lists) {
    expect(list.classList.contains("overflow-y-auto")).toBe(true);
    expect(list.textContent).toContain(web.name);
  }
  expect(scrolls({ dragInstanceId: "KANBAN" })).toEqual([]);
});

it("has a scrim behind it on a narrow window alone, while it shows", async () => {
  await open(NARROW);
  expect(scrim()).toBeNull();
  await toggle();
  expect(scrim()).not.toBeNull();
  await resize(WIDE);
  expect(shown()).toMatchObject({ sidebar: true });
  expect(scrim()).toBeNull();
  // the inbox has no sidebar to open by the shortcut
  await resize(NARROW);
  await act(async () => navigate("/acme/notifications"));
  await toggle();
  expect(scrim()).toBeNull();
});

it("stays open on a wide window at Escape and at a press on the page", async () => {
  await open(WIDE);
  await escape();
  // it is the page's own
  expect(peek()).toBeNull();
  await press(onThePage());
  expect(shown()).toMatchObject({ sidebar: true });
  expect(localStorage.getItem(KEPT)).toBeNull();
});

it.each([
  {
    from: "the sidebar",
    focused: () => buttonNamed("aria_labels.projects_sidebar.project_navigation"),
    to: headersToggle,
  },
  { from: "the extended one's search", focused: extendedSearch, to: headersToggle },
  { from: "the page under them", focused: onThePage, to: onThePage },
])("closes on a narrow window at Escape in $from, the focus not lost with it", async ({ focused, to }) => {
  await open(NARROW);
  await toggle();
  await act(async () => app.theme.toggleExtendedProjectSidebar(true));
  await act(async () => focused().focus());
  await escape({ isComposing: true });
  expect(shown()).toEqual({ sidebar: true, extended: true });
  await escape();
  expect(shown()).toEqual({ sidebar: false, extended: false });
  expect(to()).not.toBeNull();
  expect(document.activeElement).toBe(to());
});

it.each([
  { by: "a press on the scrim", close: pressScrim },
  { by: "Escape", close: () => escape() },
])("leaves what is open on the page under it as it is, closed by $by", async ({ close }) => {
  await open(NARROW);
  await toggle();
  await close();
  expect(shown()).toMatchObject({ sidebar: false });
  expect(peek()).not.toBeNull();
  await escape();
  expect(peek()).toBeNull();
});

it("cancels the line that names a new folder in it at a press on the scrim, its only way out by touch", async () => {
  await open(NARROW);
  await toggle();
  await click(buttonNamed("aria_labels.projects_sidebar.create_favorites_folder"));
  expect(namingFolder()).not.toBeNull();
  await pressScrim();
  expect(shown()).toMatchObject({ sidebar: false });
  expect(namingFolder()).toBeNull();
});

it.each([
  {
    what: "a menu of its own",
    show: () => click(buttonNamed("aria_labels.projects_sidebar.project_quick_actions")),
    opened: () => document.querySelector("[role=menu]"),
  },
  {
    what: "a dialog opened from it",
    show: () => click(buttonNamed("aria_labels.projects_sidebar.project_navigation")),
    opened: () => document.querySelector("[role=dialog]"),
  },
  {
    what: "the search of the top navigation",
    show: openSearch,
    opened: () => host.querySelector("[cmdk-list]"),
  },
  {
    what: "the line that names a new folder in it",
    show: () => click(buttonNamed("aria_labels.projects_sidebar.create_favorites_folder")),
    opened: namingFolder,
  },
])(
  "stays open on a narrow window at the Escape that closes $what, and closes at the next",
  async ({ show, opened }) => {
    await open(NARROW);
    await toggle();
    await show();
    await settled();
    expect(opened()).not.toBeNull();
    await escape();
    expect(opened()).toBeNull();
    expect(shown()).toMatchObject({ sidebar: true });
    // from a control with no tooltip: one that shows, as on the button the focus is back on, takes an Escape too
    await act(async () => linkTo("/acme/projects").focus());
    await escape();
    expect(shown()).toMatchObject({ sidebar: false });
  }
);

it.each([
  { what: "the workspace menu", show: () => openTopMenu(0) },
  { what: "the help menu", show: () => openTopMenu(1) },
  { what: "the caller's menu", show: () => openTopMenu(2) },
  { what: "the search", show: openSearch },
])(
  "lets $what of the top navigation over it and its scrim on a narrow window, while that is open",
  async ({ show }) => {
    await open(NARROW);
    await toggle();
    expect(raisedBy()).toBeNull();
    await show();
    await settled();
    expect(raisedBy()).not.toBeNull();
    // by a mark of the top navigation's own, not by one the search's list happens to make inside
    expect(raisedBy()!.closest("[cmdk-root]")).toBeNull();
    await escape();
    expect(shown()).toMatchObject({ sidebar: true });
    expect(raisedBy()).toBeNull();
  }
);

it.each(
  WAYS.flatMap((way) => [
    { ...way, from: "another page", path: undefined },
    { ...way, from: "that page itself", path: way.at },
  ])
)("closes on a narrow window as one goes to $to, from $from", async ({ at, tabs, link, path }) => {
  await open(NARROW, { tabs, path });
  await toggle();
  await click(await link());
  expect(address).toBe(at);
  expect(shown()).toMatchObject({ sidebar: false });
  expect(localStorage.getItem(KEPT)).toBeNull();
});

it.each([
  { way: "a dialog's link or the palette", go: () => navigate("/acme/projects"), at: "/acme/projects" },
  { way: "the browser's Back", go: () => navigate(-1), at: "/acme/drafts" },
])("closes on a narrow window, not on a wide one, as one goes to another page by $way", async ({ go, at }) => {
  await open(NARROW);
  await act(async () => navigate("/acme/views"));
  await toggle();
  expect(shown()).toMatchObject({ sidebar: true });
  await act(async () => go());
  expect(address).toBe(at);
  expect(shown()).toMatchObject({ sidebar: false });
  await act(async () => navigate("/acme/views"));
  await resize(WIDE);
  await act(async () => go());
  expect(shown()).toMatchObject({ sidebar: true });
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

const NEITHER = { sidebar: false, extended: false };
/**
 * Goes to a page whose sidebars are mounted anew, and says which of them have been open there, if only until something
 * closed them: one mounted closed and left so has its inert and its class as they were.
 */
async function everShownAt(go: () => unknown) {
  const changed = new Set<Node>();
  const observer = new MutationObserver((records) => records.forEach(({ target }) => changed.add(target)));
  observer.observe(document, { subtree: true, attributeFilter: ["inert", "class"] });
  await act(async () => go());
  await settled();
  observer.disconnect();
  const { sidebar, extended } = shown();
  return {
    sidebar: sidebar || changed.has(host.querySelector("#main-sidebar")!),
    extended: extended || changed.has(extendedSearch().closest("#extended-project-sidebar")!),
  };
}

describe.each([
  { page: "the settings", path: "/acme/settings" },
  { page: "the inbox", path: "/acme/notifications" },
])("on $page, which has no sidebar", ({ path }) => {
  it("the shortcut opens and closes none, not the one of the page gone to next either", async () => {
    await open(NARROW, { path });
    expect(host.querySelector("#main-sidebar")).toBeNull();
    await toggle();
    expect(await everShownAt(() => navigate("/acme/drafts"))).toEqual(NEITHER);
    await resize(WIDE);
    await act(async () => navigate(path));
    await toggle();
    await act(async () => navigate("/acme/drafts"));
    expect(shown()).toMatchObject({ sidebar: true });
    expect(localStorage.getItem(KEPT)).toBeNull();
  });

  it.each([
    { from: "a page with it", at: "/acme/drafts", offered: true },
    { from: "this one", at: path, offered: false },
  ])("the palette opened from $from offers to open and close it: $offered", async ({ at, offered }) => {
    await open(NARROW, { path: at });
    await key("k", { ctrlKey: true });
    const palette = document.querySelector("[role=dialog] [cmdk-list]")!;
    expect(palette.textContent!.includes("power_k.miscellaneous_actions.toggle_app_sidebar")).toBe(offered);
  });

  it("come to with both open on a narrow window, by a way not their own, they are closed from the first on the way back", async () => {
    await open(NARROW);
    await toggle();
    await act(async () => app.theme.toggleExtendedProjectSidebar(true));
    expect(shown()).toEqual({ sidebar: true, extended: true });
    await act(async () => navigate(path));
    expect(await everShownAt(() => navigate(-1))).toEqual(NEITHER);
  });
});

it.each([
  { on: "a narrow window", width: NARROW, kept: undefined },
  { on: "a wide one, closed by the user", width: WIDE, kept: "true" },
] as const)("has no button in the header of the settings, which do not show it: on $on", async ({ width, kept }) => {
  await open(width, { path: "/acme/settings", kept });
  expect(host.textContent).toContain("General");
  expect(buttonNamed("aria_labels.app_sidebar.toggle")).toBeNull();
});

it("is closed from the first in another workspace, opened from the palette with both open on a narrow window", async () => {
  await open(NARROW);
  await toggle();
  await act(async () => app.theme.toggleExtendedProjectSidebar(true));
  await key("o");
  await key("w");
  await settled();
  const item = [...document.querySelectorAll<HTMLElement>("[cmdk-item]")].find(({ textContent }) =>
    textContent!.includes(beta.name)
  )!;
  expect(await everShownAt(() => item.click())).toEqual(NEITHER);
  expect(address).toBe("/beta");
});
