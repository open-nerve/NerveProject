/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { CellSelection } from "@tiptap/pm/tables";
import { afterEach, describe, expect, it } from "vitest";
import { createEditor, destroyEditors } from "../../../../editor-test-fixture";
import { findTable, selectColumn, selectRow } from "../../table/utilities/helpers";
import { moveSelectedColumns, moveSelectedRows } from "./actions";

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
  it.each([
    { from: 4, to: 1, left: ["a 1 v", "e 5 z", "b 2-3 w", "c x", "d 4 y"] },
    { from: 0, to: 2, left: ["b 2-3 w", "c x", "a 1 v", "d 4 y", "e 5 z"] },
    // the merged cell goes with either of its rows
    { from: 1, to: 4, left: ["a 1 v", "d 4 y", "e 5 z", "b 2-3 w", "c x"] },
    { from: 2, to: 4, left: ["a 1 v", "d 4 y", "e 5 z", "b 2-3 w", "c x"] },
    { from: 2, to: 0, left: ["b 2-3 w", "c x", "a 1 v", "d 4 y", "e 5 z"] },
    // there is no place between its rows
    { from: 4, to: 2, left: ["a 1 v", "b 2-3 w", "c x", "d 4 y", "e 5 z"] },
    { from: 0, to: 1, left: ["a 1 v", "b 2-3 w", "c x", "d 4 y", "e 5 z"] },
  ])("takes row $from to $to", async ({ from, to, left }) => {
    const editor = await createEditor({ content: ROWS });
    editor.commands.setTextSelection(4);
    const place = findTable(editor.state.selection)!;
    const tr = selectRow(place, from, editor.state.tr);
    editor.view.dispatch(moveSelectedRows(editor, place, tr.selection as CellSelection, to, tr));
    expect(order(editor.getHTML())).toEqual(left);
  });

  it.each([
    { from: 4, to: 1, left: ["a e b c d", "1 5 2-3 4", "v z w x y"] },
    { from: 0, to: 2, left: ["b c a d e", "2-3 1 4 5", "w x v y z"] },
    { from: 1, to: 4, left: ["a d e b c", "1 4 5 2-3", "v y z w x"] },
    { from: 2, to: 4, left: ["a d e b c", "1 4 5 2-3", "v y z w x"] },
    { from: 2, to: 0, left: ["b c a d e", "2-3 1 4 5", "w x v y z"] },
    { from: 4, to: 2, left: ["a b c d e", "1 2-3 4 5", "v w x y z"] },
    { from: 0, to: 1, left: ["a b c d e", "1 2-3 4 5", "v w x y z"] },
  ])("takes column $from to $to", async ({ from, to, left }) => {
    const editor = await createEditor({ content: COLUMNS });
    editor.commands.setTextSelection(4);
    const place = findTable(editor.state.selection)!;
    const tr = selectColumn(place, from, editor.state.tr);
    editor.view.dispatch(moveSelectedColumns(editor, place, tr.selection as CellSelection, to, tr));
    expect(order(editor.getHTML())).toEqual(left);
  });
});
