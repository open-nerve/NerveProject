// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LogoProps } from "@nerve/api-client";
import { acme, beta, lab, ops, web } from "@/store/fake-project-lists";
import { fakeRoot } from "@/store/fake-root";
import { favoriteOfTarget, loadFavorites } from "@/store/favorites/fake-favorites";
import { FavoriteStore } from "@/store/favorites/favorite.store";
import { CycleStore } from "@/store/planning/cycle.store";
import { loadCycles, rowOf } from "@/store/planning/fake-cycles";
import { loadModules, moduleRowOf } from "@/store/planning/fake-modules";
import { ModuleStore } from "@/store/planning/module.store";
import { cycleOf, loadProject, moduleOf, projectTab } from "@/store/project/fake-projects";
import { ME, loadViews, viewOf } from "@/store/views/fake-views";
import { ViewStore } from "@/store/views/view.store";
import { useFavoriteItemDetails } from "./use-favorite-item-details";

// The newer copy of a favorite's target (M7/P7 spec 2.3, R7; v0 design 7.7, "the copy nerve answered last"): a row
// shows its target's name, and a project's and a view's icon, as the target's own store holds it when nerve answered
// that copy after the favorites' list, and the favorite's own when the list is the newer: a store's older copy never
// hides a name the list has newer. A cycle's and a module's icon is its kind's. Every store is real, over one fake
// nerve that answers each request when the test says; the store hooks run as plain functions.

type World = Awaited<ReturnType<typeof world>>;
const held = vi.hoisted(() => ({ world: undefined as unknown as World }));
vi.mock("@/hooks/store/use-project", () => ({ useProject: () => held.world.projects }));
vi.mock("@/hooks/store/use-cycles", () => ({ useCycles: () => held.world.cycles }));
vi.mock("@/hooks/store/use-modules", () => ({ useModules: () => held.world.modules }));
vi.mock("@/hooks/store/use-views", () => ({ useViews: () => held.world.views }));
vi.mock("@/hooks/store/use-favorites", () => ({ useFavorites: () => held.world.favorites }));

/** The stores of a tab whose caller's acme (web, ops) and beta (lab) nerve listed, each over the one fake nerve. */
async function world() {
  const { nerve, api, router, workspaceRoot, projectRoot } = await projectTab(
    { workspace: acme, projects: [web, ops] },
    { workspace: beta, projects: [lab] }
  );
  const root = fakeRoot({ router, workspaceRoot, projectRoot });
  return {
    nerve,
    projects: projectRoot.project,
    cycles: new CycleStore(root, api),
    modules: new ModuleStore(root, api),
    views: new ViewStore(root, api),
    favorites: new FavoriteStore(api),
  };
}

beforeEach(async () => {
  vi.useFakeTimers();
  held.world = await world();
});
afterEach(() => {
  vi.useRealTimers();
});

/** The icon nerve gives the target now, and the one the favorite was given when it was made. */
const rocket: LogoProps = { in_use: "emoji", emoji: { value: "128640" } };
const star: LogoProps = { in_use: "emoji", emoji: { value: "11088" } };

/** What a favorite's row shows: its name and its icon's props. */
const shown = (favorite: ReturnType<typeof favoriteOfTarget>) => {
  const { itemTitle, itemIcon } = useFavoriteItemDetails(acme.slug, favorite);
  return { title: itemTitle, icon: itemIcon.props };
};

describe("a project's favorite", () => {
  const favorite = favoriteOfTarget("project", web.id, web.id, { name: "Old web", logo_props: star });

  it("shows the project as the project store holds it, answered after the favorites' list", async () => {
    const { nerve, favorites, projects } = held.world;
    await loadFavorites(nerve, favorites, [favorite]);
    await loadProject(nerve, projects, web, { ...web, name: "Web renamed", logo_props: rocket });
    expect(shown(favorite)).toEqual({ title: "Web renamed", icon: { type: "project", logo: rocket } });
  });

  it("shows its own name and icon when the favorites' list is the newer", async () => {
    const { nerve, favorites } = held.world;
    await loadFavorites(nerve, favorites, [favorite]);
    expect(shown(favorite)).toEqual({ title: "Old web", icon: { type: "project", logo: star } });
  });
});

describe("a cycle's favorite", () => {
  const sprint = cycleOf(web, "Sprint");
  const favorite = favoriteOfTarget("cycle", sprint.id, web.id, { name: "Old sprint" });

  it("shows the cycle's name as the cycle store holds it, answered after the favorites' list", async () => {
    const { nerve, favorites, cycles } = held.world;
    await loadFavorites(nerve, favorites, [favorite]);
    await loadCycles(nerve, cycles, [rowOf(sprint)]);
    expect(shown(favorite)).toEqual({ title: "Sprint", icon: { type: "cycle" } });
  });

  it("shows its own name when the favorites' list is the newer", async () => {
    const { nerve, favorites, cycles } = held.world;
    await loadCycles(nerve, cycles, [rowOf(sprint)]);
    await loadFavorites(nerve, favorites, [favorite]);
    expect(shown(favorite)).toEqual({ title: "Old sprint", icon: { type: "cycle" } });
  });
});

describe("a module's favorite", () => {
  const auth = moduleOf(web, "Auth");
  const favorite = favoriteOfTarget("module", auth.id, web.id, { name: "Old auth" });

  it("shows the module's name as the module store holds it, answered after the favorites' list", async () => {
    const { nerve, favorites, modules } = held.world;
    await loadFavorites(nerve, favorites, [favorite]);
    await loadModules(nerve, modules, [moduleRowOf(auth)]);
    expect(shown(favorite)).toEqual({ title: "Auth", icon: { type: "module" } });
  });

  it("shows its own name when the favorites' list is the newer", async () => {
    const { nerve, favorites, modules } = held.world;
    await loadModules(nerve, modules, [moduleRowOf(auth)]);
    await loadFavorites(nerve, favorites, [favorite]);
    expect(shown(favorite)).toEqual({ title: "Old auth", icon: { type: "module" } });
  });
});

it("a view's favorite shows its own name and icon when the favorites' list is the newer", async () => {
  const { nerve, favorites, views } = held.world;
  const board = viewOf(web, "Sprint board", ME, { logo_props: rocket });
  const favorite = favoriteOfTarget("view", board.id, web.id, { name: "Old board", logo_props: star });
  await loadViews(nerve, views, web, [board]);
  await loadFavorites(nerve, favorites, [favorite]);
  expect(shown(favorite)).toEqual({ title: "Old board", icon: { type: "view", logo: star } });
});
