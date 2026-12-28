/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Module } from "@nerve/api-client";
import { useFavoriteItemDetails } from "@/components/workspace/sidebar/favorites/use-favorite-item-details";
import type { Endpoint } from "@/lib/auth/fake-nerve";
import { json, noContent, problem } from "@/lib/auth/fake-nerve";
import { drawnOnce } from "@/lib/fake-component";
import { acme, listTab, web } from "@/store/fake-project-lists";
import { sent } from "@/store/fake-queue";
import { favoriteFolder, favoriteOfTarget, loadFavorites, shownFavorites } from "@/store/favorites/fake-favorites";
import { isTargetFavorite } from "@/lib/favorites/favorite-tree";
import type { FavoriteStore } from "@/store/favorites/favorite.store";
import { loadArchivedModules, loadModules, moduleRequests, moduleRowOf } from "@/store/planning/fake-modules";
import { ModuleStore } from "@/store/planning/module.store";
import { moduleOf } from "@/store/project/fake-projects";

// A module's favorite follows it (M7/P7 spec 2.7, R12, R7): once nerve confirms the module archived or deleted, its
// favorite goes from the caller's favorites in its workspace at once, asking nerve nothing (nerve dropped it in the same
// transaction); the others stay, and unarchiving brings none back. Once nerve confirms a change of the module, its own
// or of its members, the sidebar's row shows the name nerve answered, whichever of the module and the favorites' list
// nerve answered last (re-98 I1): a change of its members keeps it. A refusal changes nothing. The module store and the
// favorites store are a tab's (listTab: the project store's own favorites store), over a fake nerve; the sidebar's row
// reads them through its store hooks.

const held = vi.hoisted(() => ({ tab: undefined as unknown as { favorites: FavoriteStore; store: ModuleStore } }));
vi.mock("@/hooks/store/use-favorites", () => ({ useFavorites: () => held.tab.favorites }));
vi.mock("@/hooks/store/use-modules", () => ({ useModules: () => held.tab.store }));
vi.mock("@/hooks/store/use-project", () => ({ useProject: () => ({}) }));
vi.mock("@/hooks/store/use-cycles", () => ({ useCycles: () => ({}) }));
vi.mock("@/hooks/store/use-views", () => ({ useViews: () => ({}) }));

const { at, archive, unarchive } = moduleRequests;
const auth = moduleOf(web, "Auth", { status: "completed", member_ids: ["u-ann"] });
const cache = moduleOf(web, "Cache");
const ofAuth = favoriteOfTarget("module", auth.id, web.id, { name: "Auth", sequence: 30000 });
const others = [
  favoriteOfTarget("module", cache.id, web.id, { name: "Cache", sequence: 40000 }),
  favoriteOfTarget("project", web.id, web.id, { sequence: 20000 }),
  favoriteFolder("Later", { sequence: 10000 }),
];
/** The caller's favorites in acme as nerve lists them: Auth's among the others. */
const listed = [others[0], ofAuth, ...others.slice(1)];
const ids = (favorites: { id: string }[]) => favorites.map(({ id }) => id);

beforeEach(() => {
  vi.useFakeTimers({ now: 1_000_000 });
});

/** A tab whose module store holds web's modules, and whose favorites store holds the caller's in acme. */
async function loaded({ listLast = true } = {}) {
  const tab = await listTab(ModuleStore);
  held.tab = tab;
  const modules = () => loadModules(tab.nerve, tab.store, [moduleRowOf(cache), moduleRowOf(auth)]);
  const favorites = () => loadFavorites(tab.nerve, tab.favorites, listed);
  if (listLast) {
    await modules();
    await favorites();
  } else {
    await favorites();
    await modules();
  }
  tab.nerve.calls.length = 0;
  return tab;
}
type Tab = Awaited<ReturnType<typeof loaded>>;

/** What the tab asked nerve since both were read: each request's method and path. */
const asked = (tab: Tab) => tab.nerve.calls.map(({ method, path }) => [method, path]);
const shownIds = (tab: Tab) => shownFavorites(tab.favorites)?.map(({ id }) => id);
/** The name the sidebar's row of Auth's favorite shows, as the favorites' list holds it now. */
const shownName = (tab: Tab) => {
  const favorite = tab.favorites.favoriteOf(acme.id, "module", auth.id);
  if (!favorite || !isTargetFavorite(favorite)) return undefined;
  return drawnOnce(() => useFavoriteItemDetails(acme.slug, favorite)).itemTitle;
};

/** Auth as nerve answers its archiving. */
const archived: Module = { ...auth, archived_at: "2026-11-02T09:00:00Z" };
const patch: Endpoint = ["PATCH", at(auth)];

const ends: {
  change: string;
  send: (store: ModuleStore) => Promise<unknown>;
  request: Endpoint;
  answer: () => Response;
}[] = [
  {
    change: "archived",
    send: (store) => store.archive(auth.id),
    request: ["POST", archive(auth)],
    answer: () => json(200, archived),
  },
  { change: "deleted", send: (store) => store.remove(auth.id), request: ["DELETE", at(auth)], answer: noContent },
];

describe("a module's favorite", () => {
  it.each(ends)(
    "goes once nerve confirms the module $change, asking nothing more: the others stay",
    async ({ send, request, answer }) => {
      const tab = await loaded();
      const done = await sent(tab.nerve, () => send(tab.store), request, answer());
      expect(done.error).toBeUndefined();
      expect(shownIds(tab)).toEqual(ids(others));
      expect(asked(tab)).toEqual([request]);
    }
  );

  it.each(ends)("stays when nerve refuses that the module be $change", async ({ send, request }) => {
    const tab = await loaded();
    const refused = await sent(tab.nerve, () => send(tab.store), request, problem(403, "forbidden"));
    expect(refused.error).toBeDefined();
    expect(shownIds(tab)).toEqual(ids(listed));
  });

  it("does not come back when nerve unarchives the module", async () => {
    const tab = await loaded();
    await sent(tab.nerve, () => tab.store.archive(auth.id), ["POST", archive(auth)], json(200, archived));
    await loadArchivedModules(tab.nerve, tab.store, [moduleRowOf(archived)]);
    const restore: Endpoint = ["POST", unarchive(auth)];
    await sent(tab.nerve, () => tab.store.unarchive(auth.id), restore, json(200, auth));
    expect(tab.store.getProjectModuleIds(web.id)).toContain(auth.id);
    expect(shownIds(tab)).toEqual(ids(others));
  });

  it.each([
    { order: "the favorites' list after the module", listLast: true },
    { order: "the module after the favorites' list", listLast: false },
  ])(
    "shows the name of a rename nerve confirms at once, nerve having answered $order, asking nothing more",
    async ({ listLast }) => {
      const tab = await loaded({ listLast });
      expect(shownName(tab)).toBe("Auth");
      const body = { name: "Auth v2" };
      await sent(tab.nerve, () => tab.store.update(auth.id, body), patch, json(200, { ...auth, ...body }));
      expect(shownName(tab)).toBe("Auth v2");
      expect(asked(tab)).toEqual([patch]);
    }
  );

  it("keeps its name through a change of the module's members, which nerve answers with the module's own", async () => {
    const tab = await loaded();
    const change = () => tab.store.changeMembers(auth.id, { add: ["u-bob"], remove: [] });
    await sent(tab.nerve, change, patch, json(200, { ...auth, member_ids: ["u-ann", "u-bob"] }));
    expect(tab.nerve.calls[0]?.body).toEqual({ member_ids: ["u-ann", "u-bob"] });
    expect(shownName(tab)).toBe("Auth");
    expect(tab.favorites.favoriteOf(acme.id, "module", auth.id)?.name).toBe("Auth");
    expect(asked(tab)).toEqual([patch]);
  });

  it("keeps its name when nerve refuses the rename", async () => {
    const tab = await loaded();
    await sent(tab.nerve, () => tab.store.update(auth.id, { name: "Auth v2" }), patch, problem(403, "forbidden"));
    expect(shownName(tab)).toBe("Auth");
    expect(tab.favorites.favoriteOf(acme.id, "module", auth.id)?.name).toBe("Auth");
  });
});
