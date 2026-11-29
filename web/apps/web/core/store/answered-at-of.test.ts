/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { acme, beta, lab, listTab, ops, web } from "@/store/fake-project-lists";
import { loadFavorites } from "@/store/favorites/fake-favorites";
import { FavoriteStore } from "@/store/favorites/favorite.store";
import { CycleStore } from "@/store/planning/cycle.store";
import { loadCycle, loadCycles, rowOf } from "@/store/planning/fake-cycles";
import { loadModule, loadModules, moduleRowOf } from "@/store/planning/fake-modules";
import { ModuleStore } from "@/store/planning/module.store";
import { cycleOf, loadProject, loadProjects, moduleOf, projectOf, projectTab } from "@/store/project/fake-projects";
import { its } from "@/store/user/fake-permissions";
import { ME, loadViews, viewOf, viewsTab } from "@/store/views/fake-views";

// When nerve answered the copy of a target each store shows (M7/P7 spec 2.3, R7): a project's, a cycle's, a module's
// and a view's answeredAtOf is the answeredAt of the copy its getter gives, of the copies the store holds (a list's
// row, its own read), on the one counter every store's answers advance, so that the sidebar tells whether it is newer
// than the favorites' list; 0 when the getter gives none, though the store holds a copy its getter does not give.

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

/** A project of acme's the project store holds in no list. */
const xyz = projectOf("XYZ", acme.id);

describe("a project's", () => {
  const tab = () => projectTab({ workspace: acme, projects: [web, ops] }, { workspace: beta, projects: [lab] });

  it("is its list's, then its own read's once that is newer, as the copy it shows", async () => {
    const { nerve, api, projectRoot } = await tab();
    const store = projectRoot.project;
    const favorites = new FavoriteStore(api);
    expect(store.answeredAtOf(web.id)).toBeGreaterThan(0);
    await loadFavorites(nerve, favorites, []);
    expect(store.answeredAtOf(web.id)).toBeLessThan(favorites.answeredAt(acme.id));
    await loadProject(nerve, store, web, { ...web, name: "Web renamed" });
    expect(store.getProjectById(web.id)?.name).toBe("Web renamed");
    expect(store.answeredAtOf(web.id)).toBeGreaterThan(favorites.answeredAt(acme.id));
  });

  it("is 0 for none it shows: one never read, one of no workspace of the caller's, one a newer list leaves out", async () => {
    const { nerve, projectRoot } = await tab();
    const store = projectRoot.project;
    expect(store.answeredAtOf("p-none")).toBe(0);
    const elsewhere = projectOf("GAM", "id-gamma");
    await loadProject(nerve, store, elsewhere);
    expect(store.getProjectById(elsewhere.id)).toBeUndefined();
    expect(store.answeredAtOf(elsewhere.id)).toBe(0);
    await loadProjects(nerve, store, acme, [ops]);
    expect(store.getProjectById(web.id)).toBeUndefined();
    expect(store.answeredAtOf(web.id)).toBe(0);
  });
});

describe("a cycle's", () => {
  const sprint = cycleOf(web, "Sprint");

  it("is its list's row's, then its own read's once that is newer, as the copy it shows", async () => {
    const { nerve, api, store } = await listTab(CycleStore);
    const favorites = new FavoriteStore(api);
    await loadCycles(nerve, store, [rowOf(sprint)]);
    expect(store.answeredAtOf(sprint.id)).toBeGreaterThan(0);
    await loadFavorites(nerve, favorites, []);
    expect(store.answeredAtOf(sprint.id)).toBeLessThan(favorites.answeredAt(acme.id));
    await loadCycle(nerve, store, { ...sprint, name: "Sprint renamed" });
    expect(store.getCycleById(sprint.id)?.name).toBe("Sprint renamed");
    expect(store.answeredAtOf(sprint.id)).toBeGreaterThan(favorites.answeredAt(acme.id));
  });

  it("is 0 for none it shows: one never read, one of a project the project store does not give", async () => {
    const { nerve, store } = await listTab(CycleStore);
    expect(store.answeredAtOf("c-none")).toBe(0);
    const hidden = cycleOf(xyz, "Hidden");
    await loadCycles(nerve, store, [rowOf(hidden)], xyz);
    expect(store.getCycleById(hidden.id)).toBeUndefined();
    expect(store.answeredAtOf(hidden.id)).toBe(0);
  });
});

describe("a module's", () => {
  const auth = moduleOf(web, "Auth");

  it("is its list's row's, then its own read's once that is newer, as the copy it shows", async () => {
    const { nerve, api, store } = await listTab(ModuleStore);
    const favorites = new FavoriteStore(api);
    await loadModules(nerve, store, [moduleRowOf(auth)]);
    expect(store.answeredAtOf(auth.id)).toBeGreaterThan(0);
    await loadFavorites(nerve, favorites, []);
    expect(store.answeredAtOf(auth.id)).toBeLessThan(favorites.answeredAt(acme.id));
    await loadModule(nerve, store, { ...auth, name: "Auth renamed" });
    expect(store.getModuleById(auth.id)?.name).toBe("Auth renamed");
    expect(store.answeredAtOf(auth.id)).toBeGreaterThan(favorites.answeredAt(acme.id));
  });

  it("is 0 for none it shows: one never read, one of a project the project store does not give", async () => {
    const { nerve, store } = await listTab(ModuleStore);
    expect(store.answeredAtOf("m-none")).toBe(0);
    const hidden = moduleOf(xyz, "Hidden");
    await loadModules(nerve, store, [moduleRowOf(hidden)], xyz);
    expect(store.getModuleById(hidden.id)).toBeUndefined();
    expect(store.answeredAtOf(hidden.id)).toBe(0);
  });
});

describe("a view's", () => {
  it("is its project's list's, then a newer list's, as the copy it shows", async () => {
    const tab = await viewsTab(its.member);
    const favorites = new FavoriteStore(tab.nerve.client());
    const board = viewOf(tab.web, "Board", ME);
    await loadViews(tab.nerve, tab.views, tab.web, [board]);
    expect(tab.views.answeredAtOf(board.id)).toBeGreaterThan(0);
    await loadFavorites(tab.nerve, favorites, []);
    expect(tab.views.answeredAtOf(board.id)).toBeLessThan(favorites.answeredAt(acme.id));
    await loadViews(tab.nerve, tab.views, tab.web, [{ ...board, name: "Board renamed" }]);
    expect(tab.views.getViewById(board.id)?.name).toBe("Board renamed");
    expect(tab.views.answeredAtOf(board.id)).toBeGreaterThan(favorites.answeredAt(acme.id));
  });

  it("is 0 for none it shows: one never read, one of a project the project store does not give", async () => {
    const tab = await viewsTab(its.member);
    expect(tab.views.answeredAtOf("v-none")).toBe(0);
    const hidden = viewOf(projectOf("XYZ", tab.acme.id), "Hidden", ME);
    await loadViews(tab.nerve, tab.views, projectOf("XYZ", tab.acme.id), [hidden]);
    expect(tab.views.getViewById(hidden.id)).toBeUndefined();
    expect(tab.views.answeredAtOf(hidden.id)).toBe(0);
  });
});
