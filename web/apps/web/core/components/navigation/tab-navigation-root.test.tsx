// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ProjectTab } from "@nerve/api-client";
import { FakeNerve, json } from "@/lib/auth/fake-nerve";
import { settle } from "@/lib/auth/fake-time";
import { StoreContext } from "@/hooks/store/store-context";
import { loadProjects, preferencesOf, projectOf } from "@/store/project/fake-projects";
import { RootStore } from "@/store/root.store";
import { loadWorkspaces, workspaceOf } from "@/store/workspace/fake-workspaces";
import { TabNavigationRoot } from "./tab-navigation-root";

// How many of a project's tabs its header shows: as many as fit with "more" beside them, whenever "more" is shown, for
// the tabs that do not fit or for those the caller put there (hide_in_more_menu), which are reached by it alone. The
// bar, the router and the stores are real, over a fake nerve; jsdom lays nothing out, so the widths are the test's:
// 100 for a tab, room for the bar.

vi.mock("@/hooks/store/store-context", async () => ({
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "one" } }, publicClient: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "one" }) }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));

const acme = workspaceOf("acme");
const web = projectOf("WEB", acme.id, { intake_view: true });
/** The bar's widths: a tab's, the gap after it, and "more" with its gap, as the bar reckons it. */
const [TAB, GAP, MORE] = [100, 4, 44];
/** The width of so many tabs side by side. */
const widthOf = (tabs: number) => tabs * TAB + (tabs - 1) * GAP;

let app: RootStore, host: HTMLDivElement, root: Root;
let room: number;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    }
  );
  // the bar holds more than one link, a tab its own alone
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (this: HTMLElement) {
    return this.querySelectorAll("a").length > 1 ? room : TAB;
  });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  app.dispose();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** Renders web's tab bar in so much room, hidden being the tabs the caller put under "more". */
async function open(width: number, hidden: ProjectTab[]) {
  room = width;
  const nerve = new FakeNerve();
  app = new RootStore(nerve.client());
  await loadWorkspaces(nerve, app.workspaceRoot, [acme]);
  await loadProjects(nerve, app.projectRoot.project, acme, [web]);
  app.router.setQuery({ workspaceSlug: acme.slug, projectId: web.id });
  nerve.respond = (call) =>
    call.answer(json(200, preferencesOf({ navigation: { default_tab: "work_items", hide_in_more_menu: hidden } })));
  await settle(app.projectRoot.preferences.fetchNavigation(web.id), "the tab bar");
  await act(async () =>
    root.render(
      <StoreContext.Provider value={app}>
        <MemoryRouter initialEntries={[`/acme/projects/${web.id}/issues`]}>
          <Routes>
            <Route
              path="/:workspaceSlug/projects/:projectId/*"
              element={<TabNavigationRoot workspaceSlug={acme.slug} projectId={web.id} />}
            />
          </Routes>
        </MemoryRouter>
      </StoreContext.Provider>
    )
  );
}
/** The tabs shown beside "more", if it is shown: those not of the copies the bar measures, which are transparent. */
function shown() {
  const links = [...host.querySelectorAll("a")].filter((link) => !link.closest(".opacity-0"));
  const more = host.querySelector('[aria-label="tab_navigation.more_tabs"]');
  return { tabs: links.map((link) => link.getAttribute("href")!.split("/").at(-1)), more: more !== null };
}

it.each<[string, number, ProjectTab[], ReturnType<typeof shown>]>([
  [
    "all, and no more, when they fit",
    widthOf(5),
    [],
    { tabs: ["issues", "cycles", "modules", "views", "intake"], more: false },
  ],
  [
    "those that fit with more, when one does not",
    widthOf(5) - 1,
    [],
    { tabs: ["issues", "cycles", "modules", "views"], more: true },
  ],
  [
    "all he did not hide, when they fit with more",
    widthOf(4) + MORE,
    ["cycles"],
    { tabs: ["issues", "modules", "views", "intake"], more: true },
  ],
  [
    "one less, when they fit but more beside them does not",
    widthOf(4),
    ["cycles"],
    { tabs: ["issues", "modules", "views"], more: true },
  ],
  [
    "two less, when one less fits but more beside it does not",
    widthOf(3),
    ["cycles"],
    { tabs: ["issues", "modules"], more: true },
  ],
])("shows %s", async (_, width, hidden, expected) => {
  await open(width, hidden);
  expect(shown()).toEqual(expected);
});

it("shows a tab in the room more took, once the one tab he hid there is turned off in the project", async () => {
  await open(widthOf(4), ["cycles"]);
  await act(async () => void app.projectRoot.project.confirmProject(web, (held) => ({ ...held, cycle_view: false })));
  expect(shown()).toEqual({ tabs: ["issues", "modules", "views", "intake"], more: false });
});

it("keeps the copies it measures the tabs by from the keyboard and from a screen reader", async () => {
  await open(widthOf(5) - 1, []);
  const links = [...host.querySelectorAll("a")];
  const reachable = links.filter((link) => !link.closest("[inert]"));
  expect(reachable.map((link) => link.getAttribute("href")!.split("/").at(-1))).toEqual(shown().tabs);
  // every tab but one is shown, and measured by a copy too
  expect(links).toHaveLength(4 + 5);
});
