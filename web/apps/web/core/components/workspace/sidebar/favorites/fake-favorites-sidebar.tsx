/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */

// The app sidebar's favorites as their tests mount them (M7/P7 spec 2.2, 2.3): a stand-in for each module the sidebar
// reads besides its favorites (a test file mocks each with this one, for instance
// vi.mock("@/hooks/store/use-project", () => import("./fake-favorites-sidebar"))): the sidebar's other parts render
// their children or nothing; the workspace store gives the caller's acme with his role there (sidebar.role); the
// targets' stores hold none, so that each row shows its favorite's own name and icon. The favorites store is a real
// one over a fake nerve, and SWR a real one with the tab's cache, the sidebar mounted at acme's projects page.

import { act, type ComponentType, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router";
import { SWRConfig } from "swr";
import { vi } from "vitest";
import type { Favorite, WorkspaceRole } from "@nerve/api-client";
import { json } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { acme, favoritesTab, listOf } from "@/store/favorites/fake-favorites";
import { workspaceOf } from "@/store/workspace/fake-workspaces";

/** The tab the sidebar is mounted in: the caller's role in acme, and his favorites' store over a fake nerve. */
export const sidebar: { role: WorkspaceRole; tab: ReturnType<typeof favoritesTab> } = {
  role: 15,
  tab: favoritesTab(),
};

// the store hooks, and the session's
export const useFavorites = () => sidebar.tab.store;
export const useWorkspace = () => ({
  getWorkspaceBySlug: (slug: string) => (slug === acme.slug ? workspaceOf(acme.slug, { role: sidebar.role }) : null),
});
export const useUserPermissions = () => ({
  getWorkspaceRoleByWorkspaceSlug: (slug: string) => (slug === acme.slug ? sidebar.role : undefined),
});
const holdsNone = { answeredAtOf: () => 0 };
export const useProject = () => ({ ...holdsNone, getProjectById: () => undefined });
export const useCycles = () => ({ ...holdsNone, getCycleById: () => undefined });
export const useModules = () => ({ ...holdsNone, getModuleById: () => undefined });
export const useViews = () => ({ ...holdsNone, getViewById: () => undefined });
export const useAppTheme = () => ({ closeNarrowSidebar: () => undefined });
export const usePlatformOS = () => ({ isMobile: false });
export const useSession = () => ({ status: "signed-in", loginId: "x" });

// the sidebar's other parts
export const SidebarWrapper = ({ children }: { children: ReactNode }) => (
  <nav aria-label="Main sidebar">{children}</nav>
);
export const SidebarMenuItems = () => null;
export const SidebarProjectsList = () => null;
export const SidebarQuickActions = () => null;

let host: HTMLDivElement | undefined, root: Root | undefined;
/** SWR's cache of the tab: it outlives a remount of the sidebar, as the app's does. */
let cache = new Map();

/** A new tab of the caller of role in acme: nothing mounted, nothing read, an empty SWR cache and browser storage. */
export function newTab(role: WorkspaceRole) {
  sidebar.role = role;
  sidebar.tab = favoritesTab();
  cache = new Map();
  window.localStorage.clear();
}

/** Lets the page's timers run. */
export const settle = () => act(async () => vi.advanceTimersByTimeAsync(50));

/**
 * Mounts the app's sidebar, AppSidebar as the test imports it (this module, which stands in for what the sidebar
 * imports, cannot import it: it would wait for itself), at acme's projects page; again after unmount, with the tab's
 * cache.
 */
export async function mount(AppSidebar: ComponentType) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <SWRConfig value={{ provider: () => cache }}>
        <MemoryRouter initialEntries={["/acme/projects"]}>
          <Routes>
            <Route path="/:workspaceSlug/*" element={<AppSidebar />} />
          </Routes>
        </MemoryRouter>
      </SWRConfig>
    )
  );
  await settle();
}

/** Unmounts the sidebar, as a move to a page without it does. */
export async function unmount() {
  await act(async () => root?.unmount());
  host?.remove();
  root = undefined;
  host = undefined;
}

/** The reads of acme's favorites sent so far. */
export const reads = () =>
  sidebar.tab.nerve.calls.filter((call) => call.method === "GET" && call.path === listOf(acme));

/** nerve answers the k-th read of acme's favorites with list, or with the response given, once it is sent. */
export async function answerRead(k: number, list: Favorite[] | Response) {
  await until(() => reads().length > k, `the favorites' read ${k}`);
  await act(async () => reads()[k]!.answer(list instanceof Response ? list : json(200, { data: list })));
  await settle();
}

/** The sidebar's element. */
export const shown = () => host!;

/** The favorites' toggle of the section, if it shows: the one button named favorites. */
export const toggle = () =>
  [...shown().querySelectorAll<HTMLButtonElement>("button")].find(
    (button) => button.textContent?.trim() === "favorites"
  );

/** Presses an element. */
export const press = (element: HTMLElement | null | undefined) =>
  act(async () => {
    element?.click();
  });

/** The section's rows and folders as they show, in order: a row by its link's name, a folder by its toggle's (no menu's). */
export const shownNames = () =>
  [...shown().querySelectorAll<HTMLElement>("a[href], button[aria-expanded]:not([aria-haspopup])")]
    .filter((element) => element !== toggle())
    .map((element) => element.textContent?.trim());

/** The section's links, in order. */
export const shownLinks = () =>
  [...shown().querySelectorAll<HTMLAnchorElement>("a[href]")].map((a) => a.getAttribute("href"));

/** The button named name (its aria-label, or its text). */
export const buttonNamed = (name: string) =>
  [...shown().querySelectorAll<HTMLButtonElement>("button")].find(
    (button) => button.getAttribute("aria-label") === name || button.textContent?.trim() === name
  );
