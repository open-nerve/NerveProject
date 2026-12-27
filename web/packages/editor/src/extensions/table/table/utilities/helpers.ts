/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { findParentNode } from "@tiptap/core";
import type { Editor } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { Selection, Transaction } from "@tiptap/pm/state";
import { CellSelection, TableMap, tableNodeTypes } from "@tiptap/pm/tables";
import type { Rect } from "@tiptap/pm/tables";
// constants
import { CORE_EXTENSIONS } from "@/constants/extension";

/**
 * @description Check if the selection is a cell selection
 * @param {Selection} selection - The selection to check
 * @returns {boolean} True if the selection is a cell selection, false otherwise
 */
export const isCellSelection = (selection: Selection): selection is CellSelection => selection instanceof CellSelection;

/**
 * @description Check if a cell is empty
 * @param {ProseMirrorNode | null} cell - The cell to check
 * @returns {boolean} True if the cell is empty, false otherwise
 */
export const isCellEmpty = (cell: ProseMirrorNode | null): boolean => {
  if (!cell || cell.content.size === 0) {
    return true;
  }

  // Check if cell has any non-empty content
  let hasContent = false;
  cell.content.forEach((node) => {
    if (node.type.name === CORE_EXTENSIONS.PARAGRAPH) {
      if (node.content.size > 0) {
        hasContent = true;
      }
    } else if (node.content.size > 0 || node.isText) {
      hasContent = true;
    }
  });

  return !hasContent;
};

export type TableNodeLocation = {
  pos: number;
  start: number;
  node: ProseMirrorNode;
};

/**
 * @description Find the table node location from the selection.
 * @param {Selection} selection - The selection.
 * @returns {TableNodeLocation | undefined} The table node location.
 */
export const findTable = (selection: Selection): TableNodeLocation | undefined =>
  findParentNode((node) => node.type.spec.tableRole === "table")(selection);

/**
 * @description Get the selected rect from the cell selection.
 * @param {CellSelection} selection - The cell selection.
 * @param {TableMap} map - The table map.
 * @returns {Rect} The selected rect.
 */
export const getSelectedRect = (selection: CellSelection, map: TableMap): Rect => {
  const start = selection.$anchorCell.start(-1);
  return map.rectBetween(selection.$anchorCell.pos - start, selection.$headCell.pos - start);
};

export type Axis = "row" | "column";

/** The merged cells on both sides of the line before a row, in these columns, or of that before a column, in these rows. */
export const getCellsAcross = (
  { map, width, height }: TableMap,
  axis: Axis,
  line: number,
  from = 0,
  to = Infinity
): number[] => {
  const isRow = axis === "row";
  if (line <= 0 || line >= (isRow ? height : width)) return [];
  const cells = new Set<number>();
  for (let index = from; index < Math.min(to, isRow ? width : height); index++) {
    const at = isRow ? line * width + index : index * width + line;
    if (map[at] && map[at] === map[at - (isRow ? width : 1)]) cells.add(map[at]);
  }
  return [...cells];
};

/**
 * Makes the cells for the places of a table that have none: a header in a first row of headers, or in a column of them
 * below it.
 */
export const emptyCells = (table: ProseMirrorNode): ((row: number, column: number) => ProseMirrorNode) => {
  const { map, width } = TableMap.get(table);
  const headers = new Set<number>();
  table.forEach((row, start) =>
    row.forEach(({ type }, at) => void (type.spec.tableRole === "header_cell" && headers.add(start + 1 + at)))
  );
  const first = map.slice(0, width).filter(Boolean);
  const hasHeaderRow = first.length > 0 && first.every((cell) => headers.has(cell));
  const columns = new Map<number, boolean>();
  map.forEach((cell, at) => {
    if (!cell || (hasHeaderRow && at < width)) return;
    columns.set(at % width, headers.has(cell) && columns.get(at % width) !== false);
  });
  const types = tableNodeTypes(table.type.schema);
  return (row, column) =>
    ((row === 0 && hasHeaderRow) || columns.get(column) ? types.header_cell : types.cell).createAndFill()!;
};

/**
 * @description Get the selected columns from the cell selection.
 * @param {Selection} selection - The selection.
 * @param {TableMap} map - The table map.
 * @returns {number[]} The selected columns.
 */
export const getSelectedColumns = (selection: Selection, map: TableMap): number[] => {
  if (isCellSelection(selection) && selection.isColSelection()) {
    const selectedRect = getSelectedRect(selection, map);
    return [...Array(selectedRect.right - selectedRect.left).keys()].map((idx) => idx + selectedRect.left);
  }

  return [];
};

/**
 * @description Get the selected rows from the cell selection.
 * @param {Selection} selection - The selection.
 * @param {TableMap} map - The table map.
 * @returns {number[]} The selected rows.
 */
export const getSelectedRows = (selection: Selection, map: TableMap): number[] => {
  if (isCellSelection(selection) && selection.isRowSelection()) {
    const selectedRect = getSelectedRect(selection, map);
    return [...Array(selectedRect.bottom - selectedRect.top).keys()].map((idx) => idx + selectedRect.top);
  }

  return [];
};

/**
 * @description Select the column.
 * @param {TableNodeLocation} table - The table node location.
 * @param {number} index - The column index.
 * @param {Transaction} tr - The transaction.
 * @returns {Transaction} The updated transaction.
 */
export const selectColumn = (table: TableNodeLocation, index: number, tr: Transaction): Transaction => {
  const { map } = TableMap.get(table.node);

  const anchorCell = table.start + map[index];
  const $anchor = tr.doc.resolve(anchorCell);

  return tr.setSelection(CellSelection.colSelection($anchor));
};

/**
 * @description Select the row.
 * @param {TableNodeLocation} table - The table node location.
 * @param {number} index - The row index.
 * @param {Transaction} tr - The transaction.
 * @returns {Transaction} The updated transaction.
 */
export const selectRow = (table: TableNodeLocation, index: number, tr: Transaction): Transaction => {
  const { map, width } = TableMap.get(table.node);

  const anchorCell = table.start + map[index * width];
  const $anchor = tr.doc.resolve(anchorCell);

  return tr.setSelection(CellSelection.rowSelection($anchor));
};

/**
 * @description Get the position of the cell widget decoration.
 * @param {TableNodeLocation} table - The table node location.
 * @param {TableMap} map - The table map.
 * @param {number} index - The index.
 * @returns {number} The position of the cell widget decoration.
 */
export const getTableCellWidgetDecorationPos = (table: TableNodeLocation, map: TableMap, index: number): number =>
  table.start + map.map[index] + 1;

/**
 * @description Get the height of the table in pixels.
 * @param {TableNodeLocation} table - The table node location.
 * @param {Editor} editor - The editor instance.
 * @returns {number} The height of the table in pixels.
 */
export const getTableHeightPx = (table: TableNodeLocation, editor: Editor): number => {
  const dom = editor.view.domAtPos(table.start);
  return dom.node.parentElement?.offsetHeight ?? 0;
};

/**
 * @description Get the width of the table in pixels.
 * @param {TableNodeLocation} table - The table node location.
 * @param {Editor} editor - The editor instance.
 * @returns {number} The width of the table in pixels.
 */
export const getTableWidthPx = (table: TableNodeLocation, editor: Editor): number => {
  const dom = editor.view.domAtPos(table.start);
  return dom.node.parentElement?.offsetWidth ?? 0;
};
