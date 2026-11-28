/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useRef, useState } from "react";
import { combine } from "@atlaskit/pragmatic-drag-and-drop/combine";
import { draggable, dropTargetForElements } from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import type { Input } from "@atlaskit/pragmatic-drag-and-drop/types";
// nerve imports
import type { Favorite } from "@nerve/api-client";
// store
import type { FavoriteDrop } from "@/store/favorites/favorite-place";

/** A favorite as its drag carries it and as a row it lands on gives it: the fields the rules read (M7/P7 spec 2.4). */
export type TargetData = Pick<Favorite, "id" | "entity_type" | "parent_id">;

/** Where on a row the pointer is: by its top or its bottom, above or below it; by a folder's middle, into it. */
export type Instruction = "reorder-above" | "reorder-below" | "make-child";

/**
 * What the sidebar does with its favorites' drags (M7/P7 spec 2.1, 2.4): whether one may start, not while a change of
 * the favorite is queued or out; and the move a drop makes, through the store's queue, said when nerve refuses it.
 */
export type FavoriteMoves = {
  movable: (favoriteId: string) => boolean;
  move: (favoriteId: string, drop: FavoriteDrop) => void;
};

/** The key of a favorite in its drag's data, which no other drag has: a project's, a work item's lands on none. */
const FAVORITE = Symbol("favorite");

/** The data of the favorite's drag. */
export const favoriteDragData = ({ id, entity_type, parent_id }: TargetData): Record<symbol, TargetData> => ({
  [FAVORITE]: { id, entity_type, parent_id },
});

/** The favorite a drag carries; nothing for a drag of anything else. */
export const draggedFavorite = (data: Record<string | symbol, unknown>): TargetData | undefined =>
  data[FAVORITE] as TargetData | undefined;

/**
 * Where on the row the pointer is (M7/P7 spec 2.4): a favorite's row by its halves; a folder's by its quarters, the top
 * one above it and the bottom one below it, its middle into it, as pragmatic-dnd's tree item has it ("standard").
 */
export function instructionAt(input: Input, row: Element, isFolder: boolean): Instruction {
  const { top, bottom, height } = row.getBoundingClientRect();
  if (!isFolder) return input.clientY < top + height / 2 ? "reorder-above" : "reorder-below";
  if (input.clientY <= top + height / 4) return "reorder-above";
  if (input.clientY >= bottom - height / 4) return "reorder-below";
  return "make-child";
}

/**
 * Whether the dragged favorite may land on the row there (M7/P7 spec 2.4): not on itself; and a folder holds no folder
 * (one level; D42, which nerve refuses too), so a folder lands neither on a folder's middle nor on a row a folder
 * holds. Where it may not land shows no drop point.
 */
export function getCanDrop(source: TargetData, target: TargetData, instruction: Instruction): boolean {
  if (source.id === target.id) return false;
  if (source.entity_type !== "folder") return true;
  return instruction !== "make-child" && target.parent_id === null;
}

/**
 * The drop a landing on the row makes (M7/P7 spec 2.4): above or below it, among its siblings; into a folder by its
 * middle. What it then sends, reckoned in its turn, or nothing (the place it has already), is the store's (move).
 */
export function dropOf(target: TargetData, instruction: Instruction): FavoriteDrop {
  if (instruction === "make-child") return { at: "into", folderId: target.id };
  return { at: instruction === "reorder-above" ? "above" : "below", rowId: target.id };
}

/** The moves of the latest render, which a drag reads as it happens: the sidebar makes them anew each render. */
function useLatest(moves: FavoriteMoves) {
  const latest = useRef(moves);
  useEffect(() => {
    latest.current = moves;
  });
  return latest;
}

/**
 * A favorite's row, or a folder's, in the sidebar's drag and drop (M7/P7 spec 2.4; pragmatic-dnd, by the pointer
 * alone, R5): dragged by its grip while no change of it is queued or out (movable), and faded while dragged; a drop
 * target for the other favorites where they may land (getCanDrop), showing where (instruction) while one is over it,
 * and moving the one dropped (dropOf). The row and its grip are given by their refs, the row registered anew when it
 * is drawn anew (a folder after its rename).
 */
export function useFavoriteDragAndDrop(favorite: TargetData, moves: FavoriteMoves) {
  const [row, rowRef] = useState<HTMLElement | null>(null);
  const [grip, gripRef] = useState<HTMLElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [instruction, setInstruction] = useState<Instruction>();
  const latest = useLatest(moves);
  const { id, entity_type, parent_id } = favorite;

  useEffect(() => {
    if (!row || !grip) return;
    const self: TargetData = { id, entity_type, parent_id };
    const at = (input: Input) => instructionAt(input, row, entity_type === "folder");
    return combine(
      draggable({
        element: row,
        dragHandle: grip,
        canDrag: () => latest.current.movable(id),
        getInitialData: () => favoriteDragData(self),
        onDragStart: () => setIsDragging(true),
        onDrop: () => setIsDragging(false),
      }),
      dropTargetForElements({
        element: row,
        canDrop: ({ source, input }) => {
          const dragged = draggedFavorite(source.data);
          return dragged !== undefined && getCanDrop(dragged, self, at(input));
        },
        onDrag: ({ location }) => setInstruction(at(location.current.input)),
        onDragLeave: () => setInstruction(undefined),
        onDrop: ({ source, location }) => {
          setInstruction(undefined);
          const dragged = draggedFavorite(source.data);
          if (dragged) latest.current.move(dragged.id, dropOf(self, at(location.current.input)));
        },
      })
    );
  }, [row, grip, id, entity_type, parent_id, latest]);

  return { rowRef, gripRef, isDragging, instruction };
}

/**
 * The favorites section's header as a drop target (M7/P7 spec 2.4, rule 3): any favorite dropped on it leaves its
 * folder, its sequence kept (one already at the top sends nothing: the store's move); over it while one is dragged.
 */
export function useFavoritesHeaderDrop(moves: FavoriteMoves) {
  const [header, headerRef] = useState<HTMLElement | null>(null);
  const [isOver, setIsOver] = useState(false);
  const latest = useLatest(moves);

  useEffect(() => {
    if (!header) return;
    return dropTargetForElements({
      element: header,
      canDrop: ({ source }) => draggedFavorite(source.data) !== undefined,
      onDragEnter: () => setIsOver(true),
      onDragLeave: () => setIsOver(false),
      onDrop: ({ source }) => {
        setIsOver(false);
        const dragged = draggedFavorite(source.data);
        if (dragged) latest.current.move(dragged.id, { at: "out" });
      },
    });
  }, [header, latest]);

  return { headerRef, isOver };
}
