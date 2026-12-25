/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Node } from "@tiptap/pm/model";
import { Plugin } from "@tiptap/pm/state";
import { tableEditing, TableMap } from "@tiptap/pm/tables";
import type { TableEditingOptions } from "@tiptap/pm/tables";

const MAX_STEPS = 300;
const MAX_CELLS = 10_000;

/** Whether tableEditing would make too many repairs in the tables that a change has touched. */
const needsTooMuch = (old: Node, current: Node) => {
  let steps = 0;
  let cells = 0;
  const isTooMuch = () => steps > MAX_STEPS || cells > MAX_CELLS;

  const count = (table: Node) => {
    const { problems, height } = TableMap.get(table);
    const rows = new Set<number>();
    const add = (row: number, lacking: number) => {
      // a row gets all of its cells in one step
      if (!rows.has(row)) steps++;
      rows.add(row);
      cells += lacking;
    };
    for (const problem of problems ?? []) {
      if (isTooMuch()) return;
      if (problem.type === "missing") add(problem.row, problem.n);
      else steps++;
      if (problem.type !== "collision") continue;
      // of two cells that overlap, one gets narrower, and leaves room in each row that it spans
      const end = Math.min(problem.row + table.nodeAt(problem.pos)!.attrs.rowspan, height);
      for (let row = problem.row; row < end && !isTooMuch(); row++) add(row, problem.n);
    }
  };

  // This is how tableEditing finds the tables. It looks for each block close to where it was, so what is behind several
  // blocks that were deleted is changed to it, too.
  const compare = (before: Node, after: Node) => {
    if (before === after) return;
    let next = 0;
    after.forEach((node, _offset, index) => {
      for (let at = next; at < Math.min(before.childCount, index + 3); at++) {
        if (before.child(at) !== node) continue;
        next = at + 1;
        return;
      }
      if (node.type.spec.tableRole === "table") count(node);
      if (node.isTextblock) return;
      const last = before.maybeChild(next);
      compare(last?.sameMarkup(node) ? last : node.copy(), node);
    });
  };
  compare(old, current);
  return isTooMuch();
};

/**
 * The table editing of prosemirror-tables, which also makes a table whole when it is edited: it adds the cells that a row
 * lacks, and parts those that overlap. Each repair is a step that copies the list of blocks around it, and all of them are
 * kept until the last is made. By the thousands, they hold up the page for seconds or exhaust its memory. A change that
 * needs so many leaves the tables as they are, and the text in them can still be edited.
 */
export const TableEditingPlugin = (options: TableEditingOptions) => {
  const { spec } = tableEditing(options);
  const editing = spec.appendTransaction!;
  return new Plugin({
    ...spec,
    appendTransaction(transactions, oldState, state) {
      if (!needsTooMuch(oldState.doc, state.doc)) return editing.call(this, transactions, oldState, state);
      // Where a cell is missing, a command for rows or columns can put a row into a row. A repair throws at that, so the
      // change does not happen. It does not here either.
      state.doc.check();
      // nothing to repair where nothing has changed; it only sees to it that a selection stays within a cell
      return editing.call(this, transactions, state, state);
    },
  });
};
