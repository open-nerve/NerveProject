// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// The settings' menu on a narrow screen, as the workspace's and a project's settings lay it out: it closes once it has
// brought the caller to a page, the one he is on too, and does not open by itself as he comes back to the settings;
// both have the frame and the height of a menu. The layouts, their sidebars and the stores are real; the pages under
// them say which they are.
import { act, type ComponentType } from "react";
import { MemoryRouter, Route, Routes, useLocation, useNavigate, useParams, type NavigateFunction } from "react-router";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import WorkspaceLayout from "@/app/(all)/[workspaceSlug]/(settings)/settings/(workspace)/layout";
import ProjectLayout from "@/app/(all)/[workspaceSlug]/(settings)/settings/projects/[projectId]/layout";
import { profilePage } from "@/components/assets/fake-profile-page";
import { StoreContext } from "@/hooks/store/store-context";
import type { RootStore } from "@/store/root.store";

vi.mock("@/lib/auth/api-client", () => ({
  tokenManager: {
    start: async () => {},
    state: { status: "signed-in", loginId: "settings-menu" },
    subscribe: () => () => {},
  },
  publicClient: {},
}));
vi.mock("@/hooks/store/store-context", async () => ({
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));

/** A route module's component, given its route's params as the router gives them. */
function RouteOf({ Component }: { Component: unknown }) {
  const params = useParams();
  const Shown = Component as ComponentType<{ params: typeof params }>;
  return <Shown params={params} />;
}
let navigate: NavigateFunction;
let path = "";
function Address() {
  navigate = useNavigate();
  path = useLocation().pathname;
  return null;
}

let tab: Awaited<ReturnType<typeof profilePage>>;
beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  tab = await profilePage();
});
afterEach(async () => {
  await tab.dispose();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const show = (address: string) =>
  act(async () =>
    tab.renderer.render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <StoreContext.Provider value={tab.app}>
          <MemoryRouter initialEntries={[address]}>
            <Address />
            <Routes>
              <Route path="/:workspaceSlug/settings" element={<RouteOf Component={WorkspaceLayout} />}>
                <Route index element={null} />
                <Route path="members" element={null} />
              </Route>
              <Route
                path="/:workspaceSlug/settings/projects/:projectId"
                element={<RouteOf Component={ProjectLayout} />}
              >
                <Route index element={null} />
                <Route path="members" element={null} />
              </Route>
              <Route path="*" element={null} />
            </Routes>
          </MemoryRouter>
        </StoreContext.Provider>
      </SWRConfig>
    )
  );
const button = () => tab.button("aria_labels.settings_menu");
/** The open menu: the sidebar beside its button; the one the page shows at a wider width is not in it. */
const menu = () => button().parentElement!.querySelector<HTMLElement>(".absolute")?.firstElementChild ?? undefined;
const open = async () => {
  await act(async () => button().click());
  expect(menu(), "the open menu").toBeDefined();
};
const pick = (href: string) => act(async () => menu()!.querySelector<HTMLElement>(`a[href="${href}"]`)!.click());

const SETTINGS = [
  { settings: "the workspace's settings", home: "/ws/settings", outside: "/ws" },
  { settings: "a project's settings", home: "/ws/settings/projects/A", outside: "/ws/projects/A/issues" },
];

it.each(SETTINGS)("in $settings, closes once a page is picked, the one shown too", async ({ home }) => {
  await show(home);
  await open();
  await pick(`${home}/members`);
  expect(path).toBe(`${home}/members`);
  expect(menu()).toBeUndefined();
  await open();
  await pick(`${home}/members`);
  expect(menu()).toBeUndefined();
});

it.each(SETTINGS)("in $settings, is closed as the caller comes back to them", async ({ home, outside }) => {
  await show(home);
  await open();
  await tab.click("common.go_back", menu());
  expect(path).toBe(outside);
  await act(async () => navigate(-1));
  expect(path).toBe(home);
  expect(menu()).toBeUndefined();
});

it.each(SETTINGS)("in $settings, has a menu's frame and height, and closes for a press beside it", async ({ home }) => {
  await show(home);
  await open();
  expect([...menu()!.classList]).toEqual(expect.arrayContaining(["max-h-100", "rounded-lg", "border", "pb-3"]));
  await act(async () => document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })));
  expect(menu()).toBeUndefined();
});
