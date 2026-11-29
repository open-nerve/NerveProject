// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Favorite, Workspace } from "@nerve/api-client";
import { favoriteOfTarget, favoritesTab, loadFavorites } from "@/store/favorites/fake-favorites";
import { moduleRowOf } from "@/store/planning/fake-modules";
import { ModuleFilterStore, type ModuleListKind } from "@/store/planning/module_filter.store";
import { moduleOf, projectOf } from "@/store/project/fake-projects";
import { callerInWeb, its, type Caller } from "@/store/user/fake-permissions";
import type { IUserPermissionStore } from "@/store/user/permissions.store";
import { ModuleAppliedFiltersList } from "./applied-filters/root";
import { listedModules } from "./fake-module-lists";
import { ModuleViewHeader } from "./module-view-header";
import { ModulesListView } from "./modules-list-view";

// A modules list's favorites filter (M7/P7 spec 2.6, R17): an option alone at the top of the list's filters' menu, no
// filter of a section nor one the menu's search finds, offered to the workspace's admins and members once their
// favorites there are held (useFavoritesOffered), on the list and not on its archive, whose modules are not offered a
// star; turned on, the list shows the caller's favorites alone, with its other filters and its search; applied, it is
// said with the others, removable, and cleared with them. It is the session's (ModuleFilterStore, the real one). The
// caller's permissions are the store's own (fake-permissions.ts), his favorites a real store over a fake nerve; the
// modules a stand-in store's, each row a stand-in that says which it is.

const held = vi.hoisted(() => ({
  filters: undefined as unknown as import("@/store/planning/module_filter.store").ModuleFilterStore,
  modules: undefined as unknown as ReturnType<typeof import("./fake-module-lists").listedModules>,
  permissions: undefined as IUserPermissionStore | undefined,
  workspace: undefined as Workspace | undefined,
  favorites: undefined as unknown as ReturnType<typeof import("@/store/favorites/fake-favorites").favoritesTab>,
}));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n-values"));
vi.mock("@/hooks/store/use-module-filters", () => ({ useModuleFilters: () => held.filters }));
vi.mock("@/hooks/store/use-modules", () => ({ useModules: () => held.modules }));
vi.mock("@/hooks/store/user", () => ({
  useUserPermissions: () => held.permissions,
  useUser: () => ({ data: { id: "u-me" } }),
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
vi.mock("@/hooks/use-planning-reads", () => ({ usePlanningReads: () => ({ readable: true, listed: true }) }));
vi.mock("./module-list-item", () => ({
  ModuleListItem: (props: { moduleId: string }) => <p data-shown="row">{props.moduleId}</p>,
}));
vi.mock("./module-card-item", () => ({
  ModuleCardItem: (props: { moduleId: string }) => <p data-shown="card">{props.moduleId}</p>,
}));
vi.mock("./module-peek-overview", () => ({ ModulePeekOverview: () => null, usePeekModule: () => [null, () => null] }));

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
  localStorage.clear();
  held.filters = new ModuleFilterStore();
  held.modules = listedModules();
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

/**
 * The caller of a role in acme and in web, his favorites in acme held as favorites (none: not read), and what is
 * rendered of web's at acme's address.
 */
async function rendered(caller: Caller, node: (projectId: string) => ReactNode, favorites?: Favorite[]) {
  const { permissions, acme, web } = await callerInWeb(caller.workspaceRole, caller.projectRole);
  Object.assign(held, { permissions, workspace: acme });
  if (favorites) await loadFavorites(held.favorites.nerve, held.favorites.store, favorites);
  await act(async () =>
    root.render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <MemoryRouter initialEntries={[`/${acme.slug}/projects/${web.id}/modules`]}>{node(web.id)}</MemoryRouter>
      </SWRConfig>
    )
  );
  return web;
}

describe("the favorites option of the filters' menu", () => {
  /** The header of web's list, or of its archive, with its filters' menu open, the caller's list held or not read. */
  async function menu(caller: Caller, list: ModuleListKind, { listHeld = true } = {}) {
    const web = await rendered(
      caller,
      (projectId) => <ModuleViewHeader workspaceSlug="acme" projectId={projectId} list={list} />,
      listHeld ? [] : undefined
    );
    await act(async () => button("common.filters")?.click());
    await settle();
    return web;
  }
  /** The menu's options, each by what it says, in their order (the header's layouts are named buttons). */
  const options = () =>
    [...host.querySelectorAll("button[aria-pressed]:not([aria-label])")].map((one) => one.textContent);
  /** The menu's filters, each by its title. */
  const titles = () =>
    [...host.querySelectorAll("button[aria-expanded]")]
      .map((one) => one.getAttribute("aria-label"))
      .filter((title) => !title?.startsWith("common."));

  it.each<Caller & { offered: boolean }>([
    { ...its.admin, offered: true },
    { ...its.member, offered: true },
    { ...its.guestAdmin, offered: true },
    { ...its.guest, offered: false },
  ])("is offered to $who, first and alone: no filter of a section", async (caller) => {
    await menu(caller, "default");
    expect(options()[0] === "favorites").toBe(caller.offered);
    expect(options().filter((one) => one === "favorites")).toHaveLength(caller.offered ? 1 : 0);
    expect(titles()).toEqual(["project_module.status", "lead", "members", "start_date", "due_date"]);
  });

  it("is offered to no one before his favorites in the workspace are held", async () => {
    await menu(its.admin, "default", { listHeld: false });
    expect(options()).not.toContain("favorites");
  });

  it("is offered on the list, not on its archive", async () => {
    await menu(its.admin, "archived");
    expect(options()).not.toContain("favorites");
    expect(titles()).toEqual(["lead", "members", "start_date", "due_date"]);
  });

  it("turns the list's favorites filter on and off, says whether it is on, and stays as the menu's search finds", async () => {
    const web = await menu(its.member, "default");
    await act(async () => button("favorites")?.click());
    expect(held.filters.getFavoritesOnly(web.id, "default")).toBe(true);
    expect(held.filters.getFavoritesOnly(web.id, "archived")).toBe(false);
    expect(button("favorites")?.getAttribute("aria-pressed")).toBe("true");
    const search = host.querySelector<HTMLInputElement>('input[aria-label="common.filter_options.search"]');
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(search, "zzz");
      search?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(options()).toEqual(["favorites"]);
    await act(async () => button("favorites")?.click());
    expect(held.filters.getFavoritesOnly(web.id, "default")).toBe(false);
  });
});

describe("the favorites filter applied", () => {
  it("is said, alone too, removable, and cleared with the others", async () => {
    const web = await rendered(its.member, (projectId) => (
      <ModuleAppliedFiltersList projectId={projectId} list="default" />
    ));
    expect(host.innerHTML).toBe("");
    await act(async () => held.filters.setFavoritesOnly(web.id, "default", true));
    expect(host.textContent).toContain("favorites");
    await act(async () => button("common.remove_item favorites")?.click());
    expect(held.filters.getFavoritesOnly(web.id, "default")).toBe(false);
    expect(host.innerHTML).toBe("");
    await act(async () => {
      held.filters.setFavoritesOnly(web.id, "default", true);
      held.filters.updateFilters(web.id, "default", { status: ["planned"] });
    });
    await act(async () => button("common.clear_all")?.click());
    expect(held.filters.getFavoritesOnly(web.id, "default")).toBe(false);
    expect(held.filters.getFilters(web.id, "default")).toEqual({});
    expect(host.innerHTML).toBe("");
  });
});

describe("the list filtered to the caller's favorites", () => {
  /** web's modules, two of them his favorites, one of them completed. */
  async function list() {
    const web = projectOf("WEB", "id-acme");
    const auth = moduleOf(web, "Auth");
    const cache = moduleOf(web, "Cache", { status: "completed" });
    const docs = moduleOf(web, "Docs");
    held.modules.show(
      "modules",
      web.id,
      [auth, cache, docs].map((one) => moduleRowOf(one))
    );
    const favorites = [cache, docs].map((one) => favoriteOfTarget("module", one.id, web.id));
    await rendered(its.member, (projectId) => <ModulesListView workspaceSlug="acme" projectId={projectId} />, [
      ...favorites,
      favoriteOfTarget("module", "m-OPS-Auth", "p-ops"),
    ]);
    return web;
  }
  const shown = () => [...host.querySelectorAll("[data-shown]")].map((one) => one.textContent);

  it("shows his favorites alone, with the list's other filters and its search", async () => {
    const web = await list();
    expect(shown()).toEqual(["m-WEB-Auth", "m-WEB-Cache", "m-WEB-Docs"]);
    await act(async () => held.filters.setFavoritesOnly(web.id, "default", true));
    expect(shown()).toEqual(["m-WEB-Cache", "m-WEB-Docs"]);
    await act(async () => held.filters.updateFilters(web.id, "default", { status: ["completed"] }));
    expect(shown()).toEqual(["m-WEB-Cache"]);
    await act(async () => held.filters.updateFilters(web.id, "default", { status: [] }));
    await act(async () => held.filters.updateSearchQuery(web.id, "default", "doc"));
    expect(shown()).toEqual(["m-WEB-Docs"]);
    await act(async () => held.filters.updateSearchQuery(web.id, "default", ""));
    await act(async () => held.filters.setFavoritesOnly(web.id, "default", false));
    expect(shown()).toEqual(["m-WEB-Auth", "m-WEB-Cache", "m-WEB-Docs"]);
  });
});
