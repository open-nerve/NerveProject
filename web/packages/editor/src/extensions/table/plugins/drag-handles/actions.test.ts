/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { CellSelection } from "@tiptap/pm/tables";
import { afterEach, describe, expect, it } from "vitest";
import { createEditor, destroyEditors } from "../../../../editor-test-fixture";
import { findTable, selectColumn, selectRow } from "../../table/utilities/helpers";
import { getMove, moveSelectedColumns, moveSelectedRows } from "./actions";

afterEach(() => {
  destroyEditors();
  document.body.replaceChildren();
});

const td = (text: string, span = "") => `<td${span}><p>${text}</p></td>`;
const table = (...rows: string[][]) =>
  `<table><tbody>${rows.map((cells) => `<tr>${cells.join("")}</tr>`).join("")}</tbody></table>`;

const ROWS = table(
  [td("a"), td("1"), td("v")],
  [td("b"), td("2-3", ' rowspan="2"'), td("w")],
  [td("c"), td("x")],
  [td("d"), td("4"), td("y")],
  [td("e"), td("5"), td("z")]
);
const COLUMNS = table(
  [td("a"), td("b"), td("c"), td("d"), td("e")],
  [td("1"), td("2-3", ' colspan="2"'), td("4"), td("5")],
  [td("v"), td("w"), td("x"), td("y"), td("z")]
);

const order = (html: string) => {
  const { body } = new DOMParser().parseFromString(html, "text/html");
  return [...body.querySelectorAll("tr")].map((row) =>
    [...row.querySelectorAll("td")].map((cell) => cell.textContent).join(" ")
  );
};

describe("what is dragged to another place in a table with merged cells", () => {
  const select = async (content: string, of: typeof selectRow, index: number) => {
    const editor = await createEditor({ content });
    editor.commands.setTextSelection(4);
    const place = findTable(editor.state.selection)!;
    const tr = of(place, index, editor.state.tr);
    return { editor, place, tr, selection: tr.selection as CellSelection };
  };

  it.each([
    { axis: "row", content: ROWS, of: selectRow },
    { axis: "column", content: COLUMNS, of: selectColumn },
  ] as const)("goes with all of a merged cell, and to no line in one: $axis", async ({ axis, content, of }) => {
    const moves = [0, 1, 2, 3].map(async (index) => {
      const { place, selection } = await select(content, of, index);
      return getMove(place, selection, axis);
    });
    const lines = [0, 1, 3, 4, 5];
    expect(await Promise.all(moves)).toEqual([
      { start: 0, end: 1, lines },
      { start: 1, end: 3, lines },
      { start: 1, end: 3, lines },
      { start: 3, end: 4, lines },
    ]);
  });

  it.each([
    { from: 4, line: 1, left: ["a 1 v", "e 5 z", "b 2-3 w", "c x", "d 4 y"] },
    { from: 0, line: 3, left: ["b 2-3 w", "c x", "a 1 v", "d 4 y", "e 5 z"] },
    { from: 1, line: 4, left: ["a 1 v", "d 4 y", "b 2-3 w", "c x", "e 5 z"] },
    { from: 1, line: 5, left: ["a 1 v", "d 4 y", "e 5 z", "b 2-3 w", "c x"] },
    { from: 2, line: 0, left: ["b 2-3 w", "c x", "a 1 v", "d 4 y", "e 5 z"] },
  ])("takes row $from to line $line", async ({ from, line, left }) => {
    const { editor, place, tr, selection } = await select(ROWS, selectRow, from);
    editor.view.dispatch(moveSelectedRows(editor, place, selection, line, tr));
    expect(order(editor.getHTML())).toEqual(left);
  });

  it.each([
    { from: 4, line: 1, left: ["a e b c d", "1 5 2-3 4", "v z w x y"] },
    { from: 0, line: 3, left: ["b c a d e", "2-3 1 4 5", "w x v y z"] },
    { from: 1, line: 4, left: ["a d b c e", "1 4 2-3 5", "v y w x z"] },
    { from: 1, line: 5, left: ["a d e b c", "1 4 5 2-3", "v y z w x"] },
    { from: 2, line: 0, left: ["b c a d e", "2-3 1 4 5", "w x v y z"] },
  ])("takes column $from to line $line", async ({ from, line, left }) => {
    const { editor, place, tr, selection } = await select(COLUMNS, selectColumn, from);
    editor.view.dispatch(moveSelectedColumns(editor, place, selection, line, tr));
    expect(order(editor.getHTML())).toEqual(left);
  });
});
