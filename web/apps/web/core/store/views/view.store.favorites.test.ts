/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LogoProps, View } from "@nerve/api-client";
import { useFavoriteItemDetails } from "@/components/workspace/sidebar/favorites/use-favorite-item-details";
import type { Endpoint, FakeNerve } from "@/lib/auth/fake-nerve";
import { answered, json, noContent, problem } from "@/lib/auth/fake-nerve";
import { drawnOnce } from "@/lib/fake-component";
import { sent } from "@/store/fake-queue";
import {
  acme,
  favoriteFolder,
  favoriteOfTarget,
  loadFavorites,
  shownFavorites,
} from "@/store/favorites/fake-favorites";
import { isTargetFavorite } from "@/lib/favorites/favorite-tree";
import type { FavoriteStore } from "@/store/favorites/favorite.store";
import { its } from "@/store/user/fake-permissions";
import { ME, loadViews, viewOf, viewRequests, viewsTab, workspaceViewOf, workspaceViewsTab } from "./fake-views";
import type { ViewStore } from "./view.store";

// A view's favorite follows it, a project's view or a workspace's own alike (M7/P7 spec 2.7, R12, R7): once nerve
// confirms the view deleted, its favorite goes from the caller's favorites in its workspace at once, asking nerve
// nothing (nerve dropped it in the same transaction); the others stay. Once nerve confirms a change of the view, the
// sidebar's row shows the name and the icon nerve answered, whichever of the view and the favorites' list nerve answered
// last (re-98 I1). A refusal changes nothing. The views store and the favorites store are a tab's (viewsTab,
// workspaceViewsTab: one fake nerve), the favorites store its root's; the sidebar's row reads them through its store
// hooks.

/** The stores of a tab, and the view whose favorite is followed. */
type Tab = { nerve: FakeNerve; views: ViewStore; favorites: FavoriteStore; view: View };
const held = vi.hoisted(() => ({ tab: undefined as unknown as { views: unknown; favorites: unknown } }));
vi.mock("@/hooks/store/use-favorites", () => ({ useFavorites: () => held.tab.favorites }));
vi.mock("@/hooks/store/use-views", () => ({ useViews: () => held.tab.views }));
vi.mock("@/hooks/store/use-project", () => ({ useProject: () => ({}) }));
vi.mock("@/hooks/store/use-cycles", () => ({ useCycles: () => ({}) }));
vi.mock("@/hooks/store/use-modules", () => ({ useModules: () => ({}) }));

/** The icon the favorite was given when it was made, and the one a change gives the view. */
const star: LogoProps = { in_use: "emoji", emoji: { value: "11088" } };
const rocket: LogoProps = { in_use: "emoji", emoji: { value: "128640" } };

beforeEach(() => {
  vi.useFakeTimers({ now: 1_000_000 });
});

/** The caller's favorites in acme as nerve lists them: the view's among the others, a folder and a project's. */
const listedWith = (view: View) => {
  const others = [
    favoriteOfTarget("view", "v-other", view.project_id, { name: "Other", sequence: 40000 }),
    favoriteOfTarget("project", "p-web", "p-web", { sequence: 20000 }),
    favoriteFolder("Later", { sequence: 10000 }),
  ];
  const fields = { name: view.name, logo_props: star, sequence: 30000 };
  const own = favoriteOfTarget("view", view.id, view.project_id, fields);
  return { others, listed: [others[0], own, ...others.slice(1)] };
};

/**
 * A tab whose views store holds the view, Bugs, web's (a project's view) or acme's own (a workspace's view), and whose
 * favorites store holds the caller's in acme, read after the view unless listLast says otherwise.
 */
const kinds = [
  {
    kind: "a project's view",
    async open(listLast: boolean): Promise<Tab> {
      const tab = await viewsTab(its.member);
      const view = viewOf(tab.web, "Bugs", ME, { logo_props: star });
      await inOrder(tab, view, () => loadViews(tab.nerve, tab.views, tab.web, [view]), listLast);
      return { ...tab, view };
    },
  },
  {
    kind: "a workspace's own view",
    async open(listLast: boolean): Promise<Tab> {
      const view = workspaceViewOf(acme, "Bugs", ME, { logo_props: star });
      const tab = await workspaceViewsTab(15, []);
      const read = () => tab.views.fetchWorkspaceViews(acme);
      const path = `/api/v0/workspaces/${acme.slug}/views`;
      await inOrder(tab, view, () => answered(tab.nerve, read, ["GET", path], { data: [view] }, "views"), listLast);
      return { ...tab, view };
    },
  },
];

/** Reads the views and the favorites, the list last when listLast says so; the requests so far forgotten. */
async function inOrder(tab: Omit<Tab, "view">, view: View, views: () => Promise<unknown>, listLast: boolean) {
  held.tab = tab;
  const favorites = () => loadFavorites(tab.nerve, tab.favorites, listedWith(view).listed);
  if (listLast) {
    await views();
    await favorites();
  } else {
    await favorites();
    await views();
  }
  tab.nerve.calls.length = 0;
}

/** What the tab asked nerve since both were read: each request's method and path. */
const asked = (tab: Tab) => tab.nerve.calls.map(({ method, path }) => [method, path]);
const shownIds = (tab: Tab) => shownFavorites(tab.favorites)?.map(({ id }) => id);
const ids = (favorites: { id: string }[]) => favorites.map(({ id }) => id);
/** What the sidebar's row of the view's favorite shows, as the favorites' list holds it now: its name and its icon. */
const shown = (tab: Tab) => {
  const favorite = tab.favorites.favoriteOf(acme.id, "view", tab.view.id);
  if (!favorite || !isTargetFavorite(favorite)) return undefined;
  const { itemTitle, itemIcon } = drawnOnce(() => useFavoriteItemDetails(acme.slug, favorite));
  return { title: itemTitle, icon: itemIcon.props.logo };
};

describe.each(kinds)("the favorite of $kind", ({ open }) => {
  it("goes once nerve confirms the view deleted, asking nothing more: the others stay", async () => {
    const tab = await open(true);
    const request: Endpoint = ["DELETE", viewRequests.at(tab.view)];
    const done = await sent(tab.nerve, () => tab.views.remove(tab.view.id), request, noContent());
    expect(done.error).toBeUndefined();
    expect(shownIds(tab)).toEqual(ids(listedWith(tab.view).others));
    expect(asked(tab)).toEqual([request]);
  });

  it("stays when nerve refuses that the view be deleted", async () => {
    const tab = await open(true);
    const request: Endpoint = ["DELETE", viewRequests.at(tab.view)];
    const refused = await sent(tab.nerve, () => tab.views.remove(tab.view.id), request, problem(403, "forbidden"));
    expect(refused.error).toBeDefined();
    expect(shownIds(tab)).toEqual(ids(listedWith(tab.view).listed));
  });

  it.each([
    { order: "the favorites' list after the view", listLast: true },
    { order: "the view after the favorites' list", listLast: false },
  ])(
    "shows the name and the icon of a change nerve confirms at once, nerve having answered $order, asking nothing more",
    async ({ listLast }) => {
      const tab = await open(listLast);
      expect(shown(tab)).toEqual({ title: "Bugs", icon: star });
      const request: Endpoint = ["PATCH", viewRequests.at(tab.view)];
      const body = { name: "Bugs triage", logo_props: rocket };
      const answer = json(200, { ...tab.view, ...body });
      await sent(tab.nerve, () => tab.views.update(tab.view.id, () => body), request, answer);
      expect(shown(tab)).toEqual({ title: "Bugs triage", icon: rocket });
      expect(asked(tab)).toEqual([request]);
    }
  );

  it("keeps its name and its icon when nerve refuses the change", async () => {
    const tab = await open(true);
    const request: Endpoint = ["PATCH", viewRequests.at(tab.view)];
    const body = { name: "Bugs triage", logo_props: rocket };
    await sent(tab.nerve, () => tab.views.update(tab.view.id, () => body), request, problem(403, "forbidden"));
    expect(shown(tab)).toEqual({ title: "Bugs", icon: star });
    expect(tab.favorites.favoriteOf(acme.id, "view", tab.view.id)).toMatchObject({ name: "Bugs", logo_props: star });
  });
});
