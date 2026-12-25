/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { Editor } from "@tiptap/core";
import { Fragment } from "@tiptap/pm/model";
import type { Node, Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { Transaction } from "@tiptap/pm/state";
import { TableMap } from "@tiptap/pm/tables";
import type { CellSelection } from "@tiptap/pm/tables";
// extensions
import { getSelectedRect } from "@/extensions/table/table/utilities/helpers";
import type { TableNodeLocation } from "@/extensions/table/table/utilities/helpers";

type TableRow = (ProseMirrorNode | null)[];
type TableRows = TableRow[];

type Axis = "row" | "column";

/** Whether a merged cell is on both sides of the line before a row, or before a column. */
const isAcross = ({ map, width, height }: TableMap, axis: Axis, line: number) => {
  const isRow = axis === "row";
  if (line <= 0 || line >= (isRow ? height : width)) return false;
  return Array.from({ length: isRow ? width : height }, (_, i) => (isRow ? line * width + i : i * width + line)).some(
    (at) => map[at] > 0 && map[at] === map[at - (isRow ? width : 1)]
  );
};

/**
 * What is moved with the selected rows or columns, from the line `start` to the line `end`, and the lines that it can be
 * put at. A merged cell goes along as a whole, and nothing goes in between the rows or columns of one.
 */
export const getMove = (table: TableNodeLocation, selection: CellSelection, axis: Axis) => {
  const map = TableMap.get(table.node);
  const rect = getSelectedRect(selection, map);
  let [start, end] = axis === "row" ? [rect.top, rect.bottom] : [rect.left, rect.right];
  while (isAcross(map, axis, start)) start--;
  while (isAcross(map, axis, end)) end++;
  const lines = Array.from({ length: (axis === "row" ? map.height : map.width) + 1 }, (_, line) => line).filter(
    (line) => !isAcross(map, axis, line)
  );
  return { start, end, lines };
};

/** Puts the selected columns at one of the lines that they can go to. */
export const moveSelectedColumns = (
  editor: Editor,
  table: TableNodeLocation,
  selection: CellSelection,
  line: number,
  tr: Transaction
): Transaction => {
  const { start, end } = getMove(table, selection, "column");
  const rows = tableToCells(table);
  for (const row of rows) {
    const moved = row.splice(start, end - start);
    row.splice(line > start ? line - moved.length : line, 0, ...moved);
  }
  tableFromCells(editor, table, rows, tr);
  return tr;
};

/** Puts the selected rows at one of the lines that they can go to. */
export const moveSelectedRows = (
  editor: Editor,
  table: TableNodeLocation,
  selection: CellSelection,
  line: number,
  tr: Transaction
): Transaction => {
  const { start, end } = getMove(table, selection, "row");
  const rows = tableToCells(table);
  const moved = rows.splice(start, end - start);
  rows.splice(line > start ? line - moved.length : line, 0, ...moved);
  tableFromCells(editor, table, rows, tr);
  return tr;
};

/**
 * @description Duplicate the selected rows.
 * @param {TableNodeLocation} table - The table node location.
 * @param {number[]} rowIndices - The indices of the rows to duplicate.
 * @param {Transaction} tr - The transaction.
 * @returns {Transaction} The updated transaction.
 */
export const duplicateRows = (table: TableNodeLocation, rowIndices: number[], tr: Transaction): Transaction => {
  const rows = tableToCells(table);

  const { map, width } = TableMap.get(table.node);

  // Validate row indices
  const maxRow = rows.length - 1;
  if (rowIndices.some((idx) => idx < 0 || idx > maxRow)) {
    console.warn("Invalid row indices for duplication");
    return tr;
  }

  const mapStart = tr.mapping.maps.length;

  const lastRowPos = map[rowIndices[rowIndices.length - 1] * width + width - 1];
  const nextRowStart = lastRowPos + (table.node.nodeAt(lastRowPos)?.nodeSize ?? 0) + 1;
  const insertPos = tr.mapping.slice(mapStart).map(table.start + nextRowStart);

  for (let i = rowIndices.length - 1; i >= 0; i--) {
    tr.insert(
      insertPos,
      rows[rowIndices[i]].filter((r) => r !== null)
    );
  }

  return tr;
};

/**
 * @description Duplicate the selected columns.
 * @param {TableNodeLocation} table - The table node location.
 * @param {number[]} columnIndices - The indices of the columns to duplicate.
 * @param {Transaction} tr - The transaction.
 * @returns {Transaction} The updated transaction.
 */
export const duplicateColumns = (table: TableNodeLocation, columnIndices: number[], tr: Transaction): Transaction => {
  const rows = tableToCells(table);

  const { map, width, height } = TableMap.get(table.node);

  // Validate column indices
  if (columnIndices.some((idx) => idx < 0 || idx >= width)) {
    console.warn("Invalid column indices for duplication");
    return tr;
  }

  const mapStart = tr.mapping.maps.length;

  for (let row = 0; row < height; row++) {
    const lastColumnPos = map[row * width + columnIndices[columnIndices.length - 1]];
    const nextColumnStart = lastColumnPos + (table.node.nodeAt(lastColumnPos)?.nodeSize ?? 0);
    const insertPos = tr.mapping.slice(mapStart).map(table.start + nextColumnStart);

    for (let i = columnIndices.length - 1; i >= 0; i--) {
      const copiedNode = rows[row][columnIndices[i]];
      if (copiedNode !== null) {
        tr.insert(insertPos, copiedNode);
      }
    }
  }

  return tr;
};

/**
 * @description Convert the table to cells.
 * @param {TableNodeLocation} table - The table node location.
 * @returns {TableRows} The table rows.
 */
const tableToCells = (table: TableNodeLocation): TableRows => {
  const { map, width, height } = TableMap.get(table.node);

  const visitedCells = new Set<number>();
  const rows: TableRows = [];
  for (let row = 0; row < height; row++) {
    const cells: (ProseMirrorNode | null)[] = [];
    for (let col = 0; col < width; col++) {
      const pos = map[row * width + col];
      cells.push(!visitedCells.has(pos) ? table.node.nodeAt(pos) : null);
      visitedCells.add(pos);
    }
    rows.push(cells);
  }

  return rows;
};

/**
 * @description Convert the cells to a table.
 * @param {Editor} editor - The editor instance.
 * @param {TableNodeLocation} table - The table node location.
 * @param {TableRows} rows - The table rows.
 * @param {Transaction} tr - The transaction.
 */
const tableFromCells = (editor: Editor, table: TableNodeLocation, rows: TableRows, tr: Transaction): void => {
  const schema = editor.schema.nodes;
  const newRowNodes = rows.map((row) =>
    schema.tableRow.create(null, row.filter((cell) => cell !== null) as readonly Node[])
  );
  const newTableNode = table.node.copy(Fragment.from(newRowNodes));
  tr.replaceWith(table.pos, table.pos + table.node.nodeSize, newTableNode);
};
