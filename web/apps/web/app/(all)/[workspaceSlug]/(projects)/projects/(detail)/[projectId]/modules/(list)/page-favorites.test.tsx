// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, type ComponentType, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes, useParams } from "react-router";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Project, Workspace } from "@nerve/api-client";
import { listedModules } from "@/components/modules/fake-module-lists";
import { signedIn } from "@/lib/auth/fake-tab";
import { favoriteOfTarget, favoritesTab, loadFavorites } from "@/store/favorites/fake-favorites";
import { moduleRowOf } from "@/store/planning/fake-modules";
import { ModuleFilterStore } from "@/store/planning/module_filter.store";
import { moduleOf } from "@/store/project/fake-projects";
import type { ProjectStore } from "@/store/project/project.store";
import { callerInWeb, its } from "@/store/user/fake-permissions";
import type { IUserPermissionStore } from "@/store/user/permissions.store";
import Layout from "./layout";
import Page from "./page";

// A project's modules list page filtered to the caller's favorites alone (M7/P7 spec 2.6, R17, re-98 I3): the page,
// its header's filters' mark and the filters applied above the list share one answer of whether the list is filtered
// (ModuleFilterStore.isFiltered), which the favorites filter, no filter of the module's fields, turns on by itself; the
// filters applied say it, removable, and the list comes back once it is removed or cleared. The page is mounted with its
// layout, its header's view of the list and the list itself; the caller's permissions are the store's own
// (fake-permissions.ts), his favorites a real store over a fake nerve, the filters a session's; the modules a stand-in
// store's, each row a stand-in that says which it is.

const held = vi.hoisted(() => ({
  modules: undefined as unknown as ReturnType<typeof import("@/components/modules/fake-module-lists").listedModules>,
  filters: undefined as unknown as import("@/store/planning/module_filter.store").ModuleFilterStore,
  permissions: undefined as IUserPermissionStore | undefined,
  projects: undefined as ProjectStore | undefined,
  workspace: undefined as Workspace | undefined,
  favorites: undefined as unknown as ReturnType<typeof import("@/store/favorites/fake-favorites").favoritesTab>,
}));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n-values"));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "x" }) }));
vi.mock("@/hooks/store/use-modules", () => ({ useModules: () => held.modules }));
vi.mock("@/hooks/store/use-module-filters", () => ({ useModuleFilters: () => held.filters }));
vi.mock("@/hooks/store/use-command-palette", () => ({
  useCommandPalette: () => ({ toggleCreateModuleModal: vi.fn() }),
}));
vi.mock("@/hooks/store/user", () => ({
  useUserPermissions: () => held.permissions,
  useUser: () => ({ data: { id: "me" } }),
}));
vi.mock("@/hooks/store/use-project", () => ({
  useProject: () => ({
    loader: "loaded",
    getProjectById: (id: string): Project | undefined => held.projects?.getProjectById(id),
  }),
}));
vi.mock("@/hooks/store/use-workspace", () => ({
  useWorkspace: () => ({
    getWorkspaceBySlug: (slug: string) => (slug === held.workspace?.slug ? held.workspace : null),
  }),
}));
vi.mock("@/hooks/store/use-favorites", () => ({ useFavorites: () => held.favorites.store }));
vi.mock("@/hooks/store/use-member", () => ({
  useMember: () => ({ workspace: { getWorkspaceMemberIds: () => [] }, getUserDetails: () => undefined }),
}));
vi.mock("@/components/breadcrumbs/common", () => ({ CommonProjectBreadcrumbs: () => null }));
vi.mock("@/components/core/app-header", () => ({
  AppHeader: (props: { header: ReactNode }) => <header>{props.header}</header>,
}));
vi.mock("@/components/modules/module-list-item", () => ({
  ModuleListItem: (props: { moduleId: string }) => <p data-shown="row">{props.moduleId}</p>,
}));
vi.mock("@/components/modules/module-peek-overview", () => ({
  ModulePeekOverview: () => null,
  usePeekModule: () => [null, () => null],
}));
vi.mock("@/components/modules/modal", () => ({ CreateUpdateModuleModal: () => null }));

/** A route module's component, given its route's params as the router gives them. */
type RouteProps = { params: Readonly<Record<string, string | undefined>> };
const routeOf = (Component: unknown) => Component as ComponentType<RouteProps>;
function RouteOf({ Component }: { Component: ComponentType<RouteProps> }) {
  const params = useParams();
  return <Component params={params} />;
}

let host: HTMLDivElement, root: ReturnType<typeof createRoot>;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  vi.spyOn(Element.prototype, "getAnimations").mockReturnValue([]);
  signedIn();
  localStorage.clear();
  held.modules = listedModules();
  held.filters = new ModuleFilterStore();
  held.favorites = favoritesTab();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const settle = () => act(async () => vi.advanceTimersByTimeAsync(100));
const button = (name: string) =>
  [...host.querySelectorAll("button")].find((one) => (one.getAttribute("aria-label") ?? one.textContent) === name);
/** The modules the list shows. */
const shown = () => [...host.querySelectorAll("[data-shown]")].map((one) => one.textContent);
/** Whether the header's filters' button is marked as filtering the list. */
const lit = () => host.querySelector('header button[aria-label="common.filters"] .bg-accent-primary') !== null;
/** Whether the filters applied show above the list. */
const applied = () => button("common.clear_all") !== undefined;

/** A member of acme and web at web's modules list, Auth and Cache, Cache his favorite. */
async function opened() {
  const { permissions, projects, acme, web } = await callerInWeb(its.member.workspaceRole, its.member.projectRole);
  Object.assign(held, { permissions, projects, workspace: acme });
  const [auth, cache] = [moduleOf(web, "Auth"), moduleOf(web, "Cache")];
  await loadFavorites(held.favorites.nerve, held.favorites.store, [favoriteOfTarget("module", cache.id, web.id)]);
  await act(async () =>
    root.render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <MemoryRouter initialEntries={[`/${acme.slug}/projects/${web.id}/modules`]}>
          <Routes>
            <Route path=":workspaceSlug/projects/:projectId/modules" element={<RouteOf Component={routeOf(Layout)} />}>
              <Route index element={<RouteOf Component={routeOf(Page)} />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </SWRConfig>
    )
  );
  await settle();
  await held.modules.answer("modules", [moduleRowOf(auth), moduleRowOf(cache)]);
  await settle();
  return { web, auth, cache };
}

/** The person turns the favorites filter on in the header's filters' menu. */
async function favoritesOnly() {
  await act(async () => button("common.filters")?.click());
  await settle();
  await act(async () => button("favorites")?.click());
  await settle();
}

it("shows the favorites filter alone applied above the list, marks the header, and brings the list back as it is removed", async () => {
  const { auth, cache } = await opened();
  expect([shown(), applied(), lit()]).toEqual([[auth.id, cache.id], false, false]);
  await favoritesOnly();
  expect([shown(), applied(), lit()]).toEqual([[cache.id], true, true]);
  await act(async () => button("common.remove_item favorites")?.click());
  expect([shown(), applied(), lit()]).toEqual([[auth.id, cache.id], false, false]);
});

it("clears the favorites filter with the others applied", async () => {
  const { web, auth, cache } = await opened();
  await favoritesOnly();
  await act(async () => held.filters.updateFilters(web.id, "default", { status: ["backlog"] }));
  expect(shown()).toEqual([cache.id]);
  await act(async () => button("common.clear_all")?.click());
  expect([shown(), applied(), lit()]).toEqual([[auth.id, cache.id], false, false]);
  expect(held.filters.getFavoritesOnly(web.id, "default")).toBe(false);
});
