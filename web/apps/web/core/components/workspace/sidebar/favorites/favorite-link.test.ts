/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { expect, it } from "vitest";
import { favoriteFolder, favoriteOfTarget } from "@/store/favorites/fake-favorites";
import { isTargetFavorite } from "@/store/favorites/favorite-tree";
import { favoriteLink } from "./favorite-link";

// Where a favorite's row goes (M7/P7 spec 2.3, R7): its target's page, a project's work items, a cycle's, a module's
// and a project's view's under its project, a workspace's own view (of no project) under the workspace's views; a
// folder is no target's, and has none. Whether the project's cycles, modules or views are turned on does not matter: the
// page says so.

const target = [
  ["a project's", favoriteOfTarget("project", "p-web", "p-web"), "/acme/projects/p-web/issues"],
  ["a cycle's", favoriteOfTarget("cycle", "c-sprint", "p-web"), "/acme/projects/p-web/cycles/c-sprint"],
  ["a module's", favoriteOfTarget("module", "m-auth", "p-web"), "/acme/projects/p-web/modules/m-auth"],
  ["a project's view's", favoriteOfTarget("view", "v-board", "p-web"), "/acme/projects/p-web/views/v-board"],
  ["a workspace's view's", favoriteOfTarget("view", "v-hot", null), "/acme/workspace-views/v-hot"],
] as const;

it.each(target)("goes from %s favorite to its target's page", (_kind, favorite, link) => {
  expect(isTargetFavorite(favorite)).toBe(true);
  expect(favoriteLink("acme", favorite)).toBe(link);
});

it("tells a folder from a target's favorite: a folder links to nothing", () => {
  expect(isTargetFavorite(favoriteFolder("Later"))).toBe(false);
});
