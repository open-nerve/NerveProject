/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { Editor } from "@tiptap/core";
import type { Command, Selection, Transaction } from "@tiptap/pm/state";
import { TableMap } from "@tiptap/pm/tables";
// constants
import { CORE_EDITOR_META } from "@/constants/meta";
// extensions
import { findTable, getSelectedRect, isCellSelection } from "@/extensions/table/table/utilities/helpers";
import type { TableNodeLocation } from "@/extensions/table/table/utilities/helpers";
// local imports
import { updateTransactionMeta } from "../drag-state";
import { inWholeTable } from "../table-editing";
import type { getMove } from "./actions";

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

/**
 * @description Construct a pseudo table element which will act as a parent for column and row drag previews.
 * @returns {HTMLTableElement} The pseudo table.
 */
export const constructDragPreviewTable = (): {
  tableElement: HTMLTableElement;
  tableBodyElement: HTMLTableSectionElement;
} => {
  const tableElement = document.createElement("table");
  tableElement.classList.add("table-drag-preview");
  tableElement.classList.add("bg-surface-1");
  tableElement.style.opacity = "0.9";
  const tableBodyElement = document.createElement("tbody");
  tableElement.appendChild(tableBodyElement);

  return { tableElement, tableBodyElement };
};

/**
 * @description Clone a table cell element.
 * @param {HTMLElement} cellElement - The cell element to clone.
 * @returns {HTMLElement} The cloned cell element.
 */
export const cloneTableCell = (
  cellElement: HTMLElement
): {
  clonedCellElement: HTMLElement;
} => {
  const clonedCellElement = cellElement.cloneNode(true) as HTMLElement;
  clonedCellElement.style.setProperty("visibility", "visible", "important");

  const widgetElement = clonedCellElement.querySelectorAll(".ProseMirror-widget");
  widgetElement.forEach((widget) => widget.remove());

  return { clonedCellElement };
};

/**
 * @description Get positions of all cells in the current selection.
 * @param {Selection} selection - The selection.
 * @param {TableNodeLocation} table - The table node location.
 * @returns {number[]} Array of cell positions.
 */
export const getSelectedCellPositions = (selection: Selection, table: TableNodeLocation): number[] => {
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
export const hideCellContent = (editor: Editor, cellPositions: number[]): void => {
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
