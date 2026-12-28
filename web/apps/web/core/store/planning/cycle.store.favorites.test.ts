/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Cycle } from "@nerve/api-client";
import { useFavoriteItemDetails } from "@/components/workspace/sidebar/favorites/use-favorite-item-details";
import type { Endpoint } from "@/lib/auth/fake-nerve";
import { json, noContent, problem } from "@/lib/auth/fake-nerve";
import { drawnOnce } from "@/lib/fake-component";
import { acme, listTab, web } from "@/store/fake-project-lists";
import { sent } from "@/store/fake-queue";
import { favoriteFolder, favoriteOfTarget, loadFavorites, shownFavorites } from "@/store/favorites/fake-favorites";
import { isTargetFavorite } from "@/lib/favorites/favorite-tree";
import type { FavoriteStore } from "@/store/favorites/favorite.store";
import { CycleStore } from "@/store/planning/cycle.store";
import { cycleRequests, loadArchivedCycles, loadCycles, rowOf } from "@/store/planning/fake-cycles";
import { cycleOf } from "@/store/project/fake-projects";

// A cycle's favorite follows it (M7/P7 spec 2.7, R12, R7): once nerve confirms the cycle archived or deleted, its
// favorite goes from the caller's favorites in its workspace at once, asking nerve nothing (nerve dropped it in the same
// transaction); the others stay, and unarchiving brings none back. Once nerve confirms a change of the cycle, the
// sidebar's row shows the name nerve answered, whichever of the cycle and the favorites' list nerve answered last
// (re-98 I1). A refusal changes nothing. The cycle store and the favorites store are a tab's (listTab: the project
// store's own favorites store), over a fake nerve; the sidebar's row reads them through its store hooks.

const held = vi.hoisted(() => ({ tab: undefined as unknown as { favorites: FavoriteStore; store: CycleStore } }));
vi.mock("@/hooks/store/use-favorites", () => ({ useFavorites: () => held.tab.favorites }));
vi.mock("@/hooks/store/use-cycles", () => ({ useCycles: () => held.tab.store }));
vi.mock("@/hooks/store/use-project", () => ({ useProject: () => ({}) }));
vi.mock("@/hooks/store/use-modules", () => ({ useModules: () => ({}) }));
vi.mock("@/hooks/store/use-views", () => ({ useViews: () => ({}) }));

const { at, archive, unarchive } = cycleRequests;
const sprint = cycleOf(web, "Sprint", { status: "completed", start_date: "2026-10-26", end_date: "2026-11-01" });
const ideas = cycleOf(web, "Ideas");
const ofSprint = favoriteOfTarget("cycle", sprint.id, web.id, { name: "Sprint", sequence: 30000 });
const others = [
  favoriteOfTarget("cycle", ideas.id, web.id, { name: "Ideas", sequence: 40000 }),
  favoriteOfTarget("project", web.id, web.id, { sequence: 20000 }),
  favoriteFolder("Later", { sequence: 10000 }),
];
/** The caller's favorites in acme as nerve lists them: the sprint's among the others. */
const listed = [others[0], ofSprint, ...others.slice(1)];
const ids = (favorites: { id: string }[]) => favorites.map(({ id }) => id);

beforeEach(() => {
  vi.useFakeTimers({ now: 1_000_000 });
});

/** A tab whose cycle store holds web's cycles, and whose favorites store holds the caller's in acme. */
async function loaded({ listLast = true } = {}) {
  const tab = await listTab(CycleStore);
  held.tab = tab;
  const cycles = () => loadCycles(tab.nerve, tab.store, [rowOf(ideas), rowOf(sprint)]);
  const favorites = () => loadFavorites(tab.nerve, tab.favorites, listed);
  if (listLast) {
    await cycles();
    await favorites();
  } else {
    await favorites();
    await cycles();
  }
  tab.nerve.calls.length = 0;
  return tab;
}
type Tab = Awaited<ReturnType<typeof loaded>>;

/** What the tab asked nerve since both were read: each request's method and path. */
const asked = (tab: Tab) => tab.nerve.calls.map(({ method, path }) => [method, path]);
const shownIds = (tab: Tab) => shownFavorites(tab.favorites)?.map(({ id }) => id);
/** The name the sidebar's row of the sprint's favorite shows, as the favorites' list holds it now. */
const shownName = (tab: Tab) => {
  const favorite = tab.favorites.favoriteOf(acme.id, "cycle", sprint.id);
  if (!favorite || !isTargetFavorite(favorite)) return undefined;
  return drawnOnce(() => useFavoriteItemDetails(acme.slug, favorite)).itemTitle;
};

/** The sprint as nerve answers its archiving. */
const archived: Cycle = { ...sprint, archived_at: "2026-11-02T09:00:00Z" };

const ends: {
  change: string;
  send: (store: CycleStore) => Promise<unknown>;
  request: Endpoint;
  answer: () => Response;
}[] = [
  {
    change: "archived",
    send: (store) => store.archive(sprint.id),
    request: ["POST", archive(sprint)],
    answer: () => json(200, archived),
  },
  { change: "deleted", send: (store) => store.remove(sprint.id), request: ["DELETE", at(sprint)], answer: noContent },
];

describe("a cycle's favorite", () => {
  it.each(ends)(
    "goes once nerve confirms the cycle $change, asking nothing more: the others stay",
    async ({ send, request, answer }) => {
      const tab = await loaded();
      const done = await sent(tab.nerve, () => send(tab.store), request, answer());
      expect(done.error).toBeUndefined();
      expect(shownIds(tab)).toEqual(ids(others));
      expect(asked(tab)).toEqual([request]);
    }
  );

  it.each(ends)("stays when nerve refuses that the cycle be $change", async ({ send, request }) => {
    const tab = await loaded();
    const refused = await sent(tab.nerve, () => send(tab.store), request, problem(403, "forbidden"));
    expect(refused.error).toBeDefined();
    expect(shownIds(tab)).toEqual(ids(listed));
  });

  it("does not come back when nerve unarchives the cycle", async () => {
    const tab = await loaded();
    await sent(tab.nerve, () => tab.store.archive(sprint.id), ["POST", archive(sprint)], json(200, archived));
    await loadArchivedCycles(tab.nerve, tab.store, [rowOf(archived)]);
    const restore: Endpoint = ["POST", unarchive(sprint)];
    await sent(tab.nerve, () => tab.store.unarchive(sprint.id), restore, json(200, sprint));
    expect(tab.store.getProjectCycleIds(web.id)).toContain(sprint.id);
    expect(shownIds(tab)).toEqual(ids(others));
  });

  it.each([
    { order: "the favorites' list after the cycle", listLast: true },
    { order: "the cycle after the favorites' list", listLast: false },
  ])(
    "shows the name of a rename nerve confirms at once, nerve having answered $order, asking nothing more",
    async ({ listLast }) => {
      const tab = await loaded({ listLast });
      expect(shownName(tab)).toBe("Sprint");
      const request: Endpoint = ["PATCH", at(sprint)];
      const body = { name: "Sprint 1" };
      await sent(tab.nerve, () => tab.store.update(sprint.id, body), request, json(200, { ...sprint, ...body }));
      expect(shownName(tab)).toBe("Sprint 1");
      expect(asked(tab)).toEqual([request]);
    }
  );

  it("keeps its name when nerve refuses the rename", async () => {
    const tab = await loaded();
    const request: Endpoint = ["PATCH", at(sprint)];
    await sent(tab.nerve, () => tab.store.update(sprint.id, { name: "Sprint 1" }), request, problem(403, "forbidden"));
    expect(shownName(tab)).toBe("Sprint");
    expect(tab.favorites.favoriteOf(acme.id, "cycle", sprint.id)?.name).toBe("Sprint");
  });
});
