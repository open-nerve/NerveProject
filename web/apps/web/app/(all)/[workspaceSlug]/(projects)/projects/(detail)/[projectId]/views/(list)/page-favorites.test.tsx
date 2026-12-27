// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Workspace } from "@nerve/api-client";
import { settle } from "@/components/common/fake-quick-actions";
import { listViews } from "@/components/views/fake-view-pages";
import { favoriteOfTarget, loadFavorites } from "@/store/favorites/fake-favorites";
import type { FavoriteStore } from "@/store/favorites/favorite.store";
import type { ProjectStore } from "@/store/project/project.store";
import { its, type Caller } from "@/store/user/fake-permissions";
import type { IUserPermissionStore } from "@/store/user/permissions.store";
import { ME, viewOf, viewsTab } from "@/store/views/fake-views";
import type { ViewStore } from "@/store/views/view.store";
import { ListPages, standInMembers } from "./fake-list-page";

// A project's views list filtered to the caller's favorites alone (M7/P7 spec 2.6, R17, re-98 I3): the first option of
// its filters' menu, one of its own, which the menu's search does not hide, offered to the workspace's admins and
// members once their favorites there are held; the list then keeps his favorites, with its search and its other
// filters. The page and the filters applied above the list share one answer of whether the list is filtered
// (viewFiltersApplied), which the favorites filter turns on by itself: the filters applied say it, removable, and the
// list comes back once it is removed or cleared. The page is mounted with its layout (fake-list-page.tsx); the caller's
// permissions are the store's own (fake-permissions.ts), his favorites and the views real stores over one fake nerve
// (viewsTab), the members a stand-in's.

const held = vi.hoisted(() => ({
  views: undefined as unknown as ViewStore,
  favorites: undefined as unknown as FavoriteStore,
  permissions: undefined as IUserPermissionStore | undefined,
  projects: undefined as ProjectStore | undefined,
  workspace: undefined as Workspace | undefined,
  members: undefined as unknown as ReturnType<typeof import("./fake-list-page").standInMembers>,
}));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n-values"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "x" }) }));
vi.mock("@/hooks/store/use-views", () => ({ useViews: () => held.views }));
vi.mock("@/hooks/store/use-favorites", () => ({ useFavorites: () => held.favorites }));
vi.mock("@/hooks/store/use-workspace", () => ({
  useWorkspace: () => ({
    getWorkspaceBySlug: (slug: string) => (slug === held.workspace?.slug ? held.workspace : null),
  }),
}));
vi.mock("@/hooks/store/use-project", () => ({
  useProject: () => ({ loader: "loaded", getProjectById: (id: string) => held.projects?.getProjectById(id) }),
}));
vi.mock("@/hooks/store/use-member", () => ({ useMember: () => held.members }));
vi.mock("@/hooks/store/user", () => ({
  useUserPermissions: () => held.permissions,
  useUser: () => ({ data: { id: "u-me" } }),
}));
vi.mock("@/hooks/use-route-workspace", () => ({ useRouteWorkspace: () => null }));
vi.mock("@/components/assets/profile-image", () => ({ ProfileAvatar: () => null }));
vi.mock("@/components/breadcrumbs/common", () => ({ CommonProjectBreadcrumbs: () => null }));
vi.mock("@/components/core/app-header", () => ({
  AppHeader: (props: { header: ReactNode }) => <header>{props.header}</header>,
}));

let host: HTMLDivElement, root: ReturnType<typeof createRoot>;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-11-24T12:00:00Z") });
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  vi.spyOn(Element.prototype, "getAnimations").mockReturnValue([]);
  held.members = standInMembers();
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

/** The names of the views the list shows, in its order. */
const rows = () => [...host.querySelectorAll("a[href*='/views/v-']")].map((link) => link.textContent);
const header = () => host.querySelector("header") ?? undefined;
const named = (name: string, within: Element | undefined = host) =>
  [...(within?.querySelectorAll<HTMLButtonElement>("button") ?? [])].find(
    (one) => (one.getAttribute("aria-label") ?? one.textContent) === name
  );
const click = async (button: HTMLElement | undefined | null) => {
  await act(async () => button?.click());
  await settle();
};
/** The options of the open filters' panel, by their titles, in their order. */
const options = () => [...(header()?.querySelectorAll<HTMLButtonElement>("button[aria-pressed]") ?? [])];
const favoritesOption = () => options().find((one) => one.textContent === "favorites");
/** Whether the filters applied show above the list. */
const applied = () => named("common.clear_all") !== undefined;

/**
 * The caller of a role in acme and web at web's views list, his favorites in acme held (Bugs his favorite) unless
 * listHeld says otherwise; nerve lists Bugs, Board (Ann's) and Triage, the last changed first: Board, Triage, Bugs.
 */
async function listed(caller: Caller, { listHeld = true } = {}) {
  const tab = await viewsTab(caller);
  Object.assign(held, {
    views: tab.views,
    favorites: tab.favorites,
    permissions: tab.permissions,
    projects: tab.projects,
    workspace: tab.acme,
  });
  const views = [
    viewOf(tab.web, "Bugs", ME, { updated_at: "2026-11-03T09:00:00Z" }),
    viewOf(tab.web, "Board", "u-ann", { updated_at: "2026-11-05T09:00:00Z" }),
    viewOf(tab.web, "Triage", ME, { updated_at: "2026-11-04T09:00:00Z" }),
  ];
  if (listHeld) await loadFavorites(tab.nerve, tab.favorites, [favoriteOfTarget("view", views[0].id, tab.web.id)]);
  await act(async () => root.render(<ListPages path={`/${tab.acme.slug}/projects/${tab.web.id}/views`} />));
  await settle();
  await listViews(tab.nerve, tab.web, views);
  return tab;
}

/** The person turns the favorites filter on in the header's filters' menu, and closes nothing. */
async function favoritesOnly() {
  await click(named("common.filters", header()));
  await click(favoritesOption());
}

it.each<Caller & { offered: boolean }>([
  { ...its.admin, offered: true },
  { ...its.member, offered: true },
  { ...its.guestAdmin, offered: true },
  { ...its.guest, offered: false },
])("offers $who the favorites filter first in the menu when he is the workspace's admin or member", async (caller) => {
  await listed(caller);
  await click(named("common.filters", header()));
  expect(options()[0]?.textContent).toBe(caller.offered ? "favorites" : "date_filter.one_week_ago");
  expect(favoritesOption() !== undefined).toBe(caller.offered);
});

it("offers no favorites filter before the caller's favorites in the workspace are held", async () => {
  await listed(its.member, { listHeld: false });
  await click(named("common.filters", header()));
  expect(options()[0]?.textContent).toBe("date_filter.one_week_ago");
});

it("keeps the favorites filter in the menu as its search finds nothing, saying whether it is on", async () => {
  await listed(its.member);
  await favoritesOnly();
  const search = header()?.querySelector<HTMLInputElement>("input[type='text']") ?? null;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(search, "zzz");
    search?.dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect(options().map((one) => [one.textContent, one.getAttribute("aria-pressed")])).toEqual([["favorites", "true"]]);
});

it("shows the favorites filter alone applied above the list, and brings the list back as it is removed", async () => {
  await listed(its.member);
  expect([rows(), applied()]).toEqual([["Board", "Triage", "Bugs"], false]);
  await favoritesOnly();
  expect([rows(), applied()]).toEqual([["Bugs"], true]);
  await click(named("common.remove_item favorites"));
  expect([rows(), applied()]).toEqual([["Board", "Triage", "Bugs"], false]);
  expect(favoritesOption()?.getAttribute("aria-pressed")).toBe("false");
});

it("keeps the favorites the list's other filters keep, and clears it with them", async () => {
  await listed(its.member);
  await favoritesOnly();
  await click(options().find((one) => one.textContent === "Ann"));
  expect(rows()).toEqual([]);
  await click(options().find((one) => one.textContent === "Ann"));
  await click(options().find((one) => one.textContent === "you"));
  expect(rows()).toEqual(["Bugs"]);
  await click(named("common.clear_all"));
  expect([rows(), applied()]).toEqual([["Board", "Triage", "Bugs"], false]);
  expect(favoritesOption()?.getAttribute("aria-pressed")).toBe("false");
});
