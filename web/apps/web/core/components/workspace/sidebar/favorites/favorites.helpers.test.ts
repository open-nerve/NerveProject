/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Input } from "@atlaskit/pragmatic-drag-and-drop/types";
import { describe, expect, it } from "vitest";
import type { Favorite } from "@nerve/api-client";
import type { FavoriteDrop } from "@/store/favorites/favorite-place";
import { favoriteFolder, favoriteOfTarget } from "@/store/favorites/fake-favorites";
import type { Instruction } from "./favorites.helpers";
import { draggedFavorite, dropOf, favoriteDragData, getCanDrop, instructionAt } from "./favorites.helpers";

// Where a favorite dragged in the sidebar lands (M7/P7 spec 2.4, R4, R5): on a favorite's row, by its half, above or
// below it; on a folder's row, by its quarters, above or below it, and into it by its middle; never on itself; a
// folder holds no folder, so a folder lands neither on a folder's middle nor on a row a folder holds. What a drop then
// sends, reckoned in its turn, is the store's (favorite-place.ts' moveOf); only a favorite's drag lands at all.

const a = favoriteOfTarget("project", "p-a", "p-a");
const later = favoriteFolder("Later");
const done = favoriteFolder("Done");
const x = favoriteOfTarget("cycle", "c-x", "p-a", { parent_id: later.id });

/** A row 40 high, 100 from the top of the window. */
const row = { getBoundingClientRect: () => ({ top: 100, bottom: 140, height: 40, left: 0, right: 200, width: 200 }) };
const pointer = (clientY: number) => ({ clientX: 50, clientY }) as Input;

describe("instructionAt", () => {
  it.each<[string, boolean, number, Instruction]>([
    ["a favorite's row, its top edge", false, 100, "reorder-above"],
    ["a favorite's row, above its middle", false, 119, "reorder-above"],
    ["a favorite's row, its middle and below", false, 120, "reorder-below"],
    ["a favorite's row, its bottom edge", false, 140, "reorder-below"],
    ["a folder's row, its top quarter", true, 110, "reorder-above"],
    ["a folder's row, its middle, from below the top quarter", true, 111, "make-child"],
    ["a folder's row, its middle, to above the bottom quarter", true, 129, "make-child"],
    ["a folder's row, its bottom quarter", true, 130, "reorder-below"],
  ])("takes %s", (_, isFolder, clientY, instruction) => {
    expect(instructionAt(pointer(clientY), row as unknown as Element, isFolder)).toBe(instruction);
  });
});

describe("getCanDrop", () => {
  it.each<[string, Favorite, Favorite, Instruction, boolean]>([
    ["a favorite above a row", a, x, "reorder-above", true],
    ["a favorite into a folder", a, later, "make-child", true],
    ["a favorite of a folder below a row at the top", x, a, "reorder-below", true],
    ["a folder above a row at the top", done, a, "reorder-above", true],
    ["a folder above a folder", done, later, "reorder-above", true],
    ["a folder below a folder", done, later, "reorder-below", true],
    ["no favorite on itself", a, a, "reorder-below", false],
    ["no folder on itself", later, later, "reorder-above", false],
    ["no folder into a folder", done, later, "make-child", false],
    ["no folder above a row a folder holds", done, x, "reorder-above", false],
    ["no folder below a row a folder holds", done, x, "reorder-below", false],
  ])("lets %s", (_, dragged, onto, instruction, allowed) => {
    expect(getCanDrop(dragged, onto, instruction)).toBe(allowed);
  });
});

describe("dropOf", () => {
  it.each<[string, Favorite, Instruction, FavoriteDrop]>([
    ["above a favorite's row", x, "reorder-above", { at: "above", rowId: x.id }],
    ["below a favorite's row", a, "reorder-below", { at: "below", rowId: a.id }],
    ["above a folder's row", later, "reorder-above", { at: "above", rowId: later.id }],
    ["below a folder's row", later, "reorder-below", { at: "below", rowId: later.id }],
    ["into a folder, on its middle", later, "make-child", { at: "into", folderId: later.id }],
  ])("drops %s", (_, onto, instruction, drop) => {
    expect(dropOf(onto, instruction)).toEqual(drop);
  });
});

describe("draggedFavorite", () => {
  it("gives the favorite a favorite's drag carries, by the fields its rules read", () => {
    expect(draggedFavorite(favoriteDragData(x))).toEqual({ id: x.id, entity_type: "cycle", parent_id: later.id });
  });

  it("gives nothing for another drag: a project's in the sidebar, a work item's", () => {
    expect(draggedFavorite({ id: "p-a", dragInstanceId: "PROJECTS" })).toBeUndefined();
    expect(draggedFavorite({ id: x.id, entity_type: "cycle", parent_id: null })).toBeUndefined();
  });
});
