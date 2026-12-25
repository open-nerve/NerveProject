// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes, useNavigate, type NavigateFunction } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { WorkspaceMenuRoot } from "@/components/workspace/sidebar/workspace-menu-root";
import { FakeNerve } from "@/lib/auth/fake-nerve";
import { StoreContext } from "@/lib/store-context";
import { loadProjects, projectOf } from "@/store/project/fake-projects";
import { RootStore } from "@/store/root.store";
import { loadWorkspaces, workspaceOf } from "@/store/workspace/fake-workspaces";
import WorkspaceLayout from "./layout";

// The app's sidebar in a narrow window, where it would leave the page no room: it is closed as the page opens in one
// and as the window's width changes there, and, opened there, it closes at a press on the page, not at one in it or in
// the extended sidebar beside it. The layout that shows them, the top navigation's workspace menu, the router and the
// stores are real, over a fake nerve; the window's size is the test's, and the command palette is left out.

vi.mock("@/lib/store-context", async () => ({
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "one" } }, publicClient: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "one" }) }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@/components/power-k/projects-app-provider", () => ({ ProjectsAppPowerKProvider: () => null }));
// the sidebar's list has no size here to scroll within
vi.mock("@atlaskit/pragmatic-drag-and-drop-auto-scroll/element", () => ({ autoScrollForElements: () => () => {} }));

const [acme, beta] = [workspaceOf("acme"), workspaceOf("beta")];
const [WIDE, NARROW] = [1280, 700];

let app: RootStore, host: HTMLDivElement, root: Root, navigate: NavigateFunction;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
/** Sets the window's size, and says so as a browser does. */
function size(width: number, height = 800) {
  Object.assign(window, { innerWidth: width, innerHeight: height });
  window.dispatchEvent(new Event("resize"));
}
beforeEach(async () => {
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
  const nerve = new FakeNerve();
  app = new RootStore(nerve.client());
  await loadWorkspaces(nerve, app.workspaceRoot, [acme, beta]);
  await loadProjects(nerve, app.projectRoot.project, acme, [projectOf("WEB", acme.id)]);
  app.router.setQuery({ workspaceSlug: acme.slug });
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
  return (
    <>
      <WorkspaceMenuRoot />
      <WorkspaceLayout />
    </>
  );
}
/** Opens a page of acme's in a window so wide. */
async function open(width: number, path = "/acme/drafts") {
  size(width);
  await act(async () =>
    root.render(
      <StoreContext.Provider value={app}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/:workspaceSlug" element={<App />}>
              <Route index element={null} />
              <Route path="*" element={<button type="button">On the page</button>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </StoreContext.Provider>
    )
  );
}
const resize = (width: number, height?: number) => act(async () => size(width, height));
/** Which of the two sidebars are open. */
const shown = () => ({
  sidebar: !host.querySelector("#main-sidebar")!.hasAttribute("inert"),
  extended: app.theme.isExtendedProjectSidebarOpened === true,
});
const buttonNamed = (name: string) => host.querySelector<HTMLElement>(`button[aria-label="${name}"]`)!;
const press = (target: Element) =>
  act(async () => void target.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true })));
const onThePage = () => host.querySelector("main button")!;

it("closes as the window gets narrow, and stays closed as it gets wide again", async () => {
  await open(WIDE);
  expect(shown()).toMatchObject({ sidebar: true });
  await resize(NARROW);
  expect(shown()).toMatchObject({ sidebar: false });
  await resize(WIDE);
  expect(shown()).toMatchObject({ sidebar: false });
});

it("is closed in a page opened in a narrow window, and in one gone to from the inbox, which has none", async () => {
  await open(NARROW);
  expect(shown()).toMatchObject({ sidebar: false });
  await act(async () => navigate("/acme/notifications"));
  expect(host.querySelector("#main-sidebar")).toBeNull();
  await act(async () => app.theme.toggleSidebar(false));
  await act(async () => navigate("/acme/drafts"));
  expect(shown()).toMatchObject({ sidebar: false });
});

it("closes, opened in a narrow window, at a press on the page, not at one in it or in the extended sidebar", async () => {
  await open(NARROW);
  await act(async () => {
    app.theme.toggleSidebar(false);
    app.theme.toggleExtendedProjectSidebar(true);
  });
  expect(shown()).toEqual({ sidebar: true, extended: true });
  await press(buttonNamed("aria_labels.projects_sidebar.project_navigation"));
  await press(host.querySelector('input[placeholder="search"]')!);
  expect(shown()).toEqual({ sidebar: true, extended: true });
  await press(onThePage());
  expect(shown()).toEqual({ sidebar: false, extended: false });
});

it("stays open, opened in a narrow window, as its height alone changes, which a phone's keyboard does", async () => {
  await open(NARROW);
  await act(async () => app.theme.toggleSidebar(false));
  await resize(NARROW, 400);
  expect(shown()).toMatchObject({ sidebar: true });
  await resize(NARROW - 60, 400);
  expect(shown()).toMatchObject({ sidebar: false });
});

it("stays open in a wide window at a press on the page", async () => {
  await open(WIDE);
  await press(onThePage());
  expect(shown()).toMatchObject({ sidebar: true });
});

it("is closed in the workspace picked in the top navigation's menu, in a narrow window", async () => {
  await open(NARROW);
  await act(async () => app.theme.toggleSidebar(false));
  await act(async () => buttonNamed("aria_labels.projects_sidebar.open_workspace_switcher").click());
  const entry = document.getElementById(beta.id)!;
  await press(entry);
  await act(async () => entry.click());
  expect(shown()).toMatchObject({ sidebar: false });
});
