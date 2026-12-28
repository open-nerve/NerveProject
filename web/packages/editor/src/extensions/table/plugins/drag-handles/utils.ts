/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { findParentNodeClosestToPos } from "@tiptap/core";
import type { Editor } from "@tiptap/core";
import type { Node as ProseMirrorNode, ResolvedPos } from "@tiptap/pm/model";
import type { Command, Selection, Transaction } from "@tiptap/pm/state";
import { TableMap } from "@tiptap/pm/tables";
import type { Mappable } from "@tiptap/pm/transform";
import type { EditorView } from "@tiptap/pm/view";
// constants
import { CORE_EDITOR_META } from "@/constants/meta";
// extensions
import { findTable, getSelectedRect, isCellSelection } from "@/extensions/table/table/utilities/helpers";
import type { Axis, TableNodeLocation } from "@/extensions/table/table/utilities/helpers";
// local imports
import { updateTransactionMeta } from "../drag-state";
import { inWholeTable } from "../table-editing";
import type { getMove } from "./actions";

/** The handles of the row and of the column that a position is in, of the table at a depth. */
export const handlesAt = (view: EditorView, $pos: ResolvedPos, depth: number): HTMLElement[] => {
  const cell = depth + 2;
  if ($pos.depth < cell) return [];
  const map = TableMap.get($pos.node(depth));
  const start = $pos.start(depth);
  const { top, left } = map.findCell($pos.before(cell) - start);
  const handleOf = (first: number, axis: string) => {
    const element = view.nodeDOM(start + map.map[first]);
    if (!(element instanceof HTMLElement)) return [];
    return Array.from(element.querySelectorAll<HTMLElement>(`:scope > div > .table-${axis}-handle-container > button`));
  };
  return [...handleOf(top * map.width, "row"), ...handleOf(left, "col")];
};

/**
 * Where a position goes whose cell a change has taken out of its table: into the one that is in that place then, or into
 * the last one that is left on that side. Nowhere if the cell still is there, or the whole table is gone.
 */
export const cellInPlace = ($pos: ResolvedPos, mapping: Mappable, doc: ProseMirrorNode): ResolvedPos | undefined => {
  const table = findParentNodeClosestToPos($pos, ({ type }) => type.spec.tableRole === "table");
  if (!table) return undefined;
  const start = mapping.mapResult(table.start, -1);
  const cell = $pos.before(table.depth + 2);
  if (start.deletedAcross || !mapping.mapResult(cell + 1).deletedAcross) return undefined;
  const { top, left } = TableMap.get(table.node).findCell(cell - table.start);
  const { map, width, height } = TableMap.get(doc.resolve(start.pos).parent);
  return doc.resolve(start.pos + map[Math.min(top, height - 1) * width + Math.min(left, width - 1)] + 1);
};

/**
 * Selects the row or the column of a handle, which needs a table that has all of its cells. One that needs too many
 * repairs stays as it is. Returns the table that the row or column is in then.
 */
export const selectByHandle = (
  editor: Editor,
  select: (table: TableNodeLocation, index: number, tr: Transaction) => Transaction,
  index: number
): TableNodeLocation | undefined => {
  const command: Command = ({ selection, tr }, dispatch) => {
    const table = findTable(selection);
    if (!table) return false;
    dispatch?.(select(table, index, tr));
    return true;
  };
  const { dispatch } = editor.view;
  if (!inWholeTable(command)(editor.state, dispatch)) command(editor.state, dispatch);
  return findTable(editor.state.selection);
};

/**
 * The line that rows or columns go to when they are dragged so many pixels: of those that they can be put at, the one
 * nearest to their side that goes ahead, and halfway the one further on. `edges` has the place of each line. At both of
 * the lines around them they stay.
 */
export const getDropLine = ({ start, end, lines }: ReturnType<typeof getMove>, edges: number[], by: number): number => {
  const ahead = edges[by < 0 ? start : end] + by;
  const distance = (line: number) => Math.abs(edges[line] - ahead);
  const [nearest] = lines.toSorted((a, b) => distance(a) - distance(b) || (by < 0 ? a - b : b - a));
  return nearest === end ? start : nearest;
};

/** How wide a table is, or how high, in pixels. */
export const getTableSize = (table: TableNodeLocation, editor: Editor, axis: Axis): number => {
  const element = editor.view.domAtPos(table.start).node.parentElement;
  return (axis === "column" ? element?.offsetWidth : element?.offsetHeight) ?? 0;
};

/**
 * How far each line between the columns, or between the rows, is from the first one. Where a merged cell is across,
 * nothing can be put.
 */
export const getEdges = (table: TableNodeLocation, editor: Editor, axis: Axis): number[] => {
  const { map, width } = TableMap.get(table.node);
  const boxes =
    axis === "column"
      ? map
          .slice(0, width)
          .map((cell) => editor.view.nodeDOM(table.start + cell) as HTMLElement)
          .map(({ offsetLeft, offsetWidth }) => ({ start: offsetLeft, size: offsetWidth }))
      : Array.from(
          (editor.view.domAtPos(table.start).node as HTMLTableSectionElement).rows,
          ({ offsetTop, offsetHeight }) => ({ start: offsetTop, size: offsetHeight })
        );
  const last = boxes[boxes.length - 1];
  return [...boxes.map(({ start }) => start), last.start + last.size].map((edge) => edge - boxes[0].start);
};

/** A copy of a cell to show while it is dragged, without what the editor draws in it. */
const cloneTableCell = (cellElement: HTMLElement): HTMLElement => {
  const clone = cellElement.cloneNode(true) as HTMLElement;
  clone.style.setProperty("visibility", "visible", "important");
  clone.querySelectorAll(".ProseMirror-widget").forEach((widget) => widget.remove());
  return clone;
};

/**
 * A table of the selected columns or rows, to show while they are dragged: as high, or as wide, as the one they are in.
 * Their own cells are hidden from then on (showCellContent).
 */
export const constructDragPreview = (
  editor: Editor,
  selection: Selection,
  table: TableNodeLocation,
  axis: Axis
): HTMLElement | undefined => {
  if (!isCellSelection(selection)) return undefined;

  // each cell keeps its size along the side that the preview has in common with the table
  const side = axis === "column" ? "height" : "width";
  const body = document.createElement("tbody");
  const cellPositions = getSelectedCellPositions(selection, table);
  for (const position of cellPositions) {
    const cellElement = editor.view.domAtPos(position + 1).node;
    if (!(cellElement instanceof HTMLElement)) continue;
    const clone = cloneTableCell(cellElement);
    clone.style[side] = `${cellElement.getBoundingClientRect()[side]}px`;
    // of a column each cell is in a row of its own, of rows all are in one
    const line = (axis === "row" && body.lastElementChild) || body.appendChild(document.createElement("tr"));
    line.appendChild(clone);
  }

  const preview = document.createElement("table");
  preview.classList.add("table-drag-preview", "bg-surface-1");
  preview.style.opacity = "0.9";
  preview.style[side] = `${getTableSize(table, editor, axis === "column" ? "row" : "column")}px`;
  preview.appendChild(body);

  hideCellContent(editor, cellPositions);
  return preview;
};

/**
 * @description Get positions of all cells in the current selection.
 * @param {Selection} selection - The selection.
 * @param {TableNodeLocation} table - The table node location.
 * @returns {number[]} Array of cell positions.
 */
const getSelectedCellPositions = (selection: Selection, table: TableNodeLocation): number[] => {
  if (!isCellSelection(selection)) return [];

  const tableMap = TableMap.get(table.node);
  const selectedRect = getSelectedRect(selection, tableMap);
  const cellsInSelection = tableMap.cellsInRect(selectedRect);

  // Convert relative positions to absolute document positions
  return cellsInSelection.map((cellPos) => table.start + cellPos);
};

/**
 * @description Hide cell content using decorations (local only, not persisted).
 * @param {Editor} editor - The editor instance.
 * @param {number[]} cellPositions - Array of cell positions to hide.
 */
const hideCellContent = (editor: Editor, cellPositions: number[]): void => {
  const tr = editor.view.state.tr;
  updateTransactionMeta(tr, cellPositions);
  tr.setMeta(CORE_EDITOR_META.ADD_TO_HISTORY, false);
  editor.view.dispatch(tr);
};

/**
 * @description Show cell content by clearing decorations.
 * @param {Editor} editor - The editor instance.
 */
export const showCellContent = (editor: Editor): void => {
  const tr = editor.view.state.tr;
  updateTransactionMeta(tr, null);
  tr.setMeta(CORE_EDITOR_META.ADD_TO_HISTORY, false);
  editor.view.dispatch(tr);
};
