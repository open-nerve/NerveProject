/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { createChainableState } from "@tiptap/core";
import type { Editor } from "@tiptap/core";
import { redoDepth, undoDepth } from "@tiptap/pm/history";
import { Fragment, Slice } from "@tiptap/pm/model";
import type { Attrs, Node } from "@tiptap/pm/model";
import { EditorState, Plugin } from "@tiptap/pm/state";
import type { Command, Selection, Transaction } from "@tiptap/pm/state";
import { CellSelection, removeColSpan, tableEditing, TableMap, tableNodeTypes } from "@tiptap/pm/tables";
import type { TableEditingOptions } from "@tiptap/pm/tables";
// constants
import { CORE_EDITOR_META } from "@/constants/meta";
// local imports
import { emptyCells, findTable, getSelectedRect, isCellSelection } from "../table/utilities/helpers";
import { pasteCells } from "./paste-cells";

const MAX_STEPS = 300;
const MAX_CELLS = 10_000;

/** Whether it takes too many repairs to make tables whole. */
const needTooMuch = (tables: Node[]) => {
  let steps = 0;
  let cells = 0;
  const isTooMuch = () => steps > MAX_STEPS || cells > MAX_CELLS;

  for (const table of tables) {
    const { problems, height } = TableMap.get(table);
    const rows = new Set<number>();
    const add = (row: number, lacking: number) => {
      // a row gets all of its cells in one step
      if (!rows.has(row)) steps++;
      rows.add(row);
      cells += lacking;
    };
    for (const problem of problems ?? []) {
      if (isTooMuch()) return true;
      if (problem.type === "missing") add(problem.row, problem.n);
      else steps++;
      if (problem.type !== "collision") continue;
      // of two cells that overlap, one gets narrower, and leaves room in each row that it spans
      const end = Math.min(problem.row + table.nodeAt(problem.pos)!.attrs.rowspan, height);
      for (let row = problem.row; row < end && !isTooMuch(); row++) add(row, problem.n);
    }
  }
  return isTooMuch();
};

/** The tables that a change has touched, and where they are. */
const changedTables = (old: Node, current: Node) => {
  const tables: { table: Node; pos: number }[] = [];
  // It looks for each block close to where it was, so what is behind several blocks that were deleted is changed to it.
  const compare = (before: Node, after: Node, start: number) => {
    if (before === after) return;
    let next = 0;
    after.forEach((node, offset, index) => {
      for (let at = next; at < Math.min(before.childCount, index + 3); at++) {
        if (before.child(at) !== node) continue;
        next = at + 1;
        return;
      }
      const pos = start + offset;
      if (node.type.spec.tableRole === "table") tables.push({ table: node, pos });
      if (node.isTextblock) return;
      const last = before.maybeChild(next);
      compare(last?.sameMarkup(node) ? last : node.copy(), node, pos + 1);
    });
  };
  compare(old, current, 0);
  return tables;
};

/** Whether a table has places without a cell, or cells that overlap or go on below its end. */
const isRagged = (table: Node) => !!TableMap.get(table).problems?.some(({ type }) => type !== "colwidth mismatch");

/** Gives the table at `pos` all of its cells, or removes it if it has none. */
const makeWhole = (tr: Transaction, pos: number): void => {
  const table = tr.doc.nodeAt(pos)!;
  const { problems, map, width } = TableMap.get(table);
  if (!width) return void tr.delete(pos, pos + table.nodeSize);

  const changed = new Map<number, Attrs>();
  for (const problem of problems ?? []) {
    if (!("pos" in problem)) continue;
    const attrs = table.nodeAt(problem.pos)!.attrs as Parameters<typeof removeColSpan>[0];
    if (problem.type === "colwidth mismatch") changed.set(problem.pos, { ...attrs, colwidth: problem.colwidth });
    else if (problem.type === "overlong_rowspan")
      changed.set(problem.pos, { ...attrs, rowspan: attrs.rowspan - problem.n });
    else changed.set(problem.pos, removeColSpan(attrs, attrs.colspan - problem.n, problem.n));
  }
  for (const [at, attrs] of changed) tr.setNodeMarkup(pos + 1 + at, null, attrs);
  // Only once no cells overlap is it known which places have none.
  if (changed.size) return makeWhole(tr, pos);
  if (!problems) return;

  // The cells that a row lacks go to its end, where they are seen to be missing. From the last row up, so that the ends
  // of the others stay where they are.
  const $rows = tr.doc.resolve(pos + 1);
  const emptyCell = emptyCells(table);
  for (const problem of problems.toReversed()) {
    if (problem.type !== "missing") continue;
    const { row } = problem;
    const cells = map
      .slice(row * width, (row + 1) * width)
      .flatMap((cell, column) => (cell ? [] : emptyCell(row, column)));
    tr.insert($rows.posAtIndex(row + 1) - 1, cells);
  }
};

/**
 * Runs a command for the rows or columns of a table once that has all of its cells: a place without one counts as the
 * first row, which the command would then change, or put into another. It is the table around the selection, unless `at`
 * says where it is. What makes it whole and what the command does are one change. In a table that needs too many repairs,
 * the command does nothing.
 */
export const inWholeTable =
  (command: Command, at?: number): Command =>
  (state, dispatch) => {
    const pos = at ?? findTable(state.selection)?.pos;
    if (pos === undefined) return false;
    const table = state.doc.nodeAt(pos)!;
    if (!isRagged(table)) return command(state, dispatch);
    // where there is no cell at all, nothing says how many are missing
    if (!TableMap.get(table).width || needTooMuch([table])) return false;
    // The command gets a transaction of its own. Some look up a place through all that is in the one they are given.
    const whole = EditorState.create({ doc: state.doc, selection: state.selection }).tr;
    makeWhole(whole, pos);
    return command(
      EditorState.create({ doc: whole.doc, selection: whole.selection }),
      dispatch &&
        ((change) => {
          const { tr } = state;
          for (const step of [...whole.steps, ...change.steps]) tr.step(step);
          tr.setSelection(change.selection.getBookmark().resolve(tr.doc));
          if (change.scrolledIntoView) tr.scrollIntoView();
          // Where it only selects something, or has changed nothing in the end, there is nothing to undo or to save.
          if (!change.docChanged)
            tr.setMeta(CORE_EDITOR_META.ADD_TO_HISTORY, false)
              .setMeta(CORE_EDITOR_META.REPAIRS, "made")
              .setMeta("preventUpdate", true);
          dispatch(tr);
        })
    );
  };

/** Whether a selection of cells has a place without one in it. The first row of the table would be selected with them. */
const isOverGap = (selection: Selection): selection is CellSelection => {
  if (!isCellSelection(selection)) return false;
  const map = TableMap.get(selection.$anchorCell.node(-1));
  const { left, right, top, bottom } = getSelectedRect(selection, map);
  return map.map.some((cell, index) => {
    const row = Math.floor(index / map.width);
    const column = index % map.width;
    return !cell && row >= top && row < bottom && column >= left && column < right;
  });
};

/** A table as an edit of it leaves it apart from what is edited: with all of its cells, unless it needs too many repairs. */
export const wholeTable = (table: Node): Node => {
  if (!TableMap.get(table).problems || needTooMuch([table])) return table;
  const { tr } = EditorState.create({ doc: table.type.schema.topNodeType.create(null, table) });
  makeWhole(tr, 0);
  return tr.doc.firstChild!;
};

/** Ends the cells of a table with its last row, however many repairs it needs otherwise. */
const withinRows = (table: Node) => {
  const rows = table.children.map((row, index) => {
    const left = table.childCount - index;
    const cells = row.children.map((cell) =>
      cell.attrs.rowspan > left ? cell.type.create({ ...cell.attrs, rowspan: left }, cell.content) : cell
    );
    return row.copy(Fragment.from(cells));
  });
  return table.copy(Fragment.from(rows));
};

/**
 * Makes a table whole that is pasted on its own, or rows of one, or cells of a row. Copied from a part of a table, it may
 * have cells that go on below its end. The table that it is pasted into would grow by as many rows.
 */
const withWholeTable = (slice: Slice) => {
  const { type } = slice.content.firstChild ?? {};
  if (!type?.spec.tableRole) return slice;
  const { row, table } = tableNodeTypes(type.schema);
  const around = type === table ? [] : type === row ? [table] : [row, table];
  let content = around.reduce((inside, outside) => Fragment.from(outside.create(null, inside)), slice.content);
  if (content.childCount > 1) return slice;
  content = Fragment.from(wholeTable(withinRows(content.firstChild!)));
  for (let depth = 0; depth < around.length; depth++) content = content.firstChild!.content;
  return new Slice(content, slice.openStart, slice.openEnd);
};

/**
 * The table editing of prosemirror-tables, but for what it does to a table that is edited while it lacks cells, or has
 * some that overlap: that is makeWhole here. Each repair is a step that copies the list of blocks around it, and all of
 * them are kept until the last is made. By the thousands, they hold up the page for seconds or exhaust its memory. A
 * change that needs so many leaves the tables as they are, and the text in them can still be edited.
 */
export const TableEditingPlugin = (editor: Editor, options: TableEditingOptions) => {
  const { spec } = tableEditing(options);
  return new Plugin({
    ...spec,
    props: {
      ...spec.props,
      handlePaste(view, _event, slice) {
        const paste = pasteCells(withWholeTable(slice));
        return inWholeTable(paste)(view.state, view.dispatch) || paste(view.state, view.dispatch);
      },
    },
    appendTransaction(transactions, oldState, state) {
      const { tr } = state;
      const tables = changedTables(oldState.doc, state.doc);
      // An undo brings back what was there, places without a cell included. It alone adds something to redo. There may also
      // be less to undo because the history has got too long, or the document is another one. A redo alone adds something to
      // undo while there still is something to redo. What is appended to either becomes a part of it, without the steps on
      // the other side being moved along, which would then change a wrong place.
      const isUndo = redoDepth(state) > redoDepth(oldState);
      const isRedo = redoDepth(state) > 0 && undoDepth(state) > undoDepth(oldState);
      // the cells that tables were given are taken back for the redo that follows, which brings those that it needs
      const isBeforeRedo = transactions.some((change) => change.getMeta(CORE_EDITOR_META.REPAIRS) === "undone");
      const isHistory = isUndo || isRedo || isBeforeRedo;
      if (!isHistory && !needTooMuch(tables.map(({ table }) => table)))
        for (const { pos } of tables.toReversed()) makeWhole(tr, pos);

      // Told that nothing has changed, it only sees to it that a selection stays within a cell.
      const repaired = createChainableState({ state, transaction: tr });
      spec.appendTransaction!.call(this, transactions, repaired, repaired);

      const { selection } = tr;
      if (isOverGap(selection)) {
        const { $anchorCell, $headCell } = selection;
        // a text that is only read is not changed by selecting something in it
        const staysRagged = isHistory || !editor.isEditable || needTooMuch([$anchorCell.node(-1)]);
        // A key that leads into the gap itself finds no cell to select up to. It does the next time.
        if (staysRagged || $headCell.nodeAfter?.type.spec.tableRole === "row")
          tr.setSelection(new CellSelection($anchorCell));
        if (!staysRagged) makeWhole(tr, $anchorCell.before(-1));
        // To select something is nothing to undo.
        tr.setMeta(CORE_EDITOR_META.ADD_TO_HISTORY, false);
      }
      // all that it does to the text is to give tables what they lacked
      if (tr.docChanged) tr.setMeta(CORE_EDITOR_META.REPAIRS, "made");
      return tr.docChanged || tr.selectionSet ? tr : undefined;
    },
  });
};
