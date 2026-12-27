/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { Fragment } from "@tiptap/pm/model";
import type { Node, Slice } from "@tiptap/pm/model";
import type { Command, Transaction } from "@tiptap/pm/state";
import {
  __pastedCells as pastedCells,
  cellAround,
  CellSelection,
  removeColSpan,
  TableMap,
  tableNodeTypes,
} from "@tiptap/pm/tables";
import type { __Area as Area } from "@tiptap/pm/tables";
import { Transform } from "@tiptap/pm/transform";
// local imports
import { emptyCells, getCellsAcross, getSelectedRect, isCellSelection } from "../table/utilities/helpers";
import type { Axis } from "../table/utilities/helpers";

type CellAttrs = Parameters<typeof removeColSpan>[0];

/** What is pasted, in a cell. */
const asCell = (slice: Slice): Area => {
  const cell = tableNodeTypes(slice.content.firstChild!.type.schema).cell.createAndFill()!;
  const { doc } = new Transform(cell).replace(0, cell.content.size, slice);
  return { width: 1, height: 1, rows: [Fragment.from(doc)] };
};

/** The cells that fill a selection: over and over where it is larger, and as far as they go into it where it is smaller. */
const fitted = ({ width, height, rows }: Area, toWidth: number, toHeight: number): Area => {
  const types = tableNodeTypes(rows[0]!.firstChild!.type.schema);
  const table = types.table.create(
    null,
    rows.map((cells) => types.row.create(null, cells))
  );
  const map = TableMap.get(table);
  const starts: number[] = [];
  table.forEach((_row, offset) => void starts.push(offset + 1));

  const fittedRow = (row: number) => {
    const cells: Node[] = [];
    for (let start = 0; start < toWidth; start += width)
      rows[row % height]!.forEach((cell, offset) => {
        const left = start + map.colCount(starts[row % height]! + offset);
        if (left >= toWidth) return;
        const { colspan, rowspan } = cell.attrs as CellAttrs;
        const span = Math.min(colspan, toWidth - left);
        const attrs = removeColSpan(cell.attrs as CellAttrs, span, colspan - span);
        cells.push(cell.type.create({ ...attrs, rowspan: Math.min(rowspan, toHeight - row) }, cell.content));
      });
    return Fragment.from(cells);
  };
  return { width: toWidth, height: toHeight, rows: Array.from({ length: toHeight }, (_, row) => fittedRow(row)) };
};

/** Gives the table at `pos` more rows and columns, so that it is as large as this at least. */
const grow = (tr: Transaction, pos: number, toWidth: number, toHeight: number) => {
  const table = tr.doc.nodeAt(pos)!;
  const { width, height } = TableMap.get(table);
  const emptyCell = emptyCells(table);
  const cellsFrom = (row: number, column: number) =>
    Array.from({ length: Math.max(width, toWidth) - column }, (_, index) => emptyCell(row, column + index));

  if (toHeight > height) {
    const { row } = tableNodeTypes(table.type.schema);
    const rows = Array.from({ length: toHeight - height }, (_, index) =>
      row.create(null, cellsFrom(height + index, 0))
    );
    tr.insert(pos + table.nodeSize - 1, rows);
  }
  if (toWidth <= width) return;
  const $rows = tr.doc.resolve(pos + 1);
  for (let row = height - 1; row >= 0; row--) tr.insert($rows.posAtIndex(row + 1) - 1, cellsFrom(row, width));
};

/** Parts the merged cells that are on both sides of a line, in the rows or columns from one to another. The upper or left part keeps the text. */
const partAt = (tr: Transaction, pos: number, axis: Axis, line: number, from: number, to: number) => {
  const table = tr.doc.nodeAt(pos)!;
  const map = TableMap.get(table);
  // from the last one, so that the places of the others stay
  for (const at of getCellsAcross(map, axis, line, from, to).toReversed()) {
    const cell = table.nodeAt(at)!;
    const attrs = cell.attrs as CellAttrs;
    const { top, bottom, left, right } = map.findCell(at);
    const [first, second, behind] =
      axis === "row"
        ? [{ ...attrs, rowspan: line - top }, { ...attrs, rowspan: bottom - line }, map.positionAt(line, left, table)]
        : [removeColSpan(attrs, line - left, right - line), removeColSpan(attrs, 0, line - left), at + cell.nodeSize];
    tr.insert(pos + 1 + behind, cell.type.createAndFill(second)!);
    tr.setNodeMarkup(pos + 1 + at, null, first);
  }
};

/**
 * Pastes cells over those from that of the caret on, or anything over the selected cells, and selects what it has pasted.
 * A selection that goes out of the cell it begins in is any text, and not for it.
 * prosemirror-tables does the same but for its mistakes: it puts the lower part of a merged cell at a wrong place, or
 * forgets it, when an edge of what is pasted goes through that cell, cuts merged cells that are pasted too short, and
 * fails where there is none that ends in the last row and column.
 */
export const pasteCells =
  (slice: Slice): Command =>
  (state, dispatch) => {
    const { selection, tr } = state;
    const $cell = isCellSelection(selection) ? selection.$anchorCell : cellAround(selection.$anchor);
    if (!$cell || !slice.size) return false;
    const start = $cell.start(-1);
    const pos = start - 1;
    const map = TableMap.get($cell.node(-1));
    let cells = pastedCells(slice);
    let at: { top: number; left: number };
    if (isCellSelection(selection)) {
      const rect = getSelectedRect(selection, map);
      cells = fitted(cells ?? asCell(slice), rect.right - rect.left, rect.bottom - rect.top);
      at = rect;
    } else {
      if (!cells || cellAround(selection.$head)?.pos !== $cell.pos) return false;
      at = map.findCell($cell.pos - start);
    }
    if (!dispatch) return true;

    const { top, left } = at;
    const bottom = top + cells.height;
    const right = left + cells.width;
    grow(tr, pos, right, bottom);
    for (const line of [top, bottom]) partAt(tr, pos, "row", line, left, right);
    for (const line of [left, right]) partAt(tr, pos, "column", line, top, bottom);

    const parted = tr.doc.nodeAt(pos)!;
    const places = TableMap.get(parted);
    for (let row = bottom - 1; row >= top; row--)
      tr.replaceWith(
        start + places.positionAt(row, left, parted),
        start + places.positionAt(row, right, parted),
        cells.rows[row - top]!
      );

    const pasted = TableMap.get(tr.doc.nodeAt(pos)!);
    const cellAt = (row: number, column: number) => pasted.map[row * pasted.width + column];
    const first = cellAt(top, left)!;
    // A table that lacks too many cells to be made whole may have none in the last place.
    dispatch(
      tr.setSelection(CellSelection.create(tr.doc, start + first, start + (cellAt(bottom - 1, right - 1) || first)))
    );
    return true;
  };
