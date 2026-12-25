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
  [td("a"), td("1")],
  [td("b"), td("2-3", ' rowspan="2"')],
  [td("c")],
  [td("d"), td("4")],
  [td("e"), td("5")]
);
const COLUMNS = table(
  [td("a"), td("b"), td("c"), td("d"), td("e")],
  [td("1"), td("2-3", ' colspan="2"'), td("4"), td("5")]
);

const order = (html: string) => {
  const { body } = new DOMParser().parseFromString(html, "text/html");
  return [...body.querySelectorAll("tr")].map((row) =>
    [...row.querySelectorAll("td")].map((cell) => cell.textContent).join(" ")
  );
};

describe("what is dragged to another place in a table with merged cells", () => {
  it.each([
    { from: 4, to: 1, left: ["a 1", "e 5", "b 2-3", "c", "d 4"] },
    { from: 0, to: 2, left: ["b 2-3", "c", "a 1", "d 4", "e 5"] },
    // the merged cell goes with either of its rows
    { from: 2, to: 4, left: ["a 1", "d 4", "e 5", "b 2-3", "c"] },
    // there is no place between its rows
    { from: 4, to: 2, left: ["a 1", "b 2-3", "c", "d 4", "e 5"] },
    { from: 0, to: 1, left: ["a 1", "b 2-3", "c", "d 4", "e 5"] },
  ])("takes row $from to $to", async ({ from, to, left }) => {
    const editor = await createEditor({ content: ROWS });
    editor.commands.setTextSelection(4);
    const place = findTable(editor.state.selection)!;
    const tr = selectRow(place, from, editor.state.tr);
    editor.view.dispatch(moveSelectedRows(editor, place, tr.selection as CellSelection, to, tr));
    expect(order(editor.getHTML())).toEqual(left);
  });

  it.each([
    { from: 4, to: 1, left: ["a e b c d", "1 5 2-3 4"] },
    { from: 0, to: 2, left: ["b c a d e", "2-3 1 4 5"] },
    { from: 4, to: 2, left: ["a b c d e", "1 2-3 4 5"] },
    { from: 0, to: 1, left: ["a b c d e", "1 2-3 4 5"] },
  ])("takes column $from to $to", async ({ from, to, left }) => {
    const editor = await createEditor({ content: COLUMNS });
    editor.commands.setTextSelection(4);
    const place = findTable(editor.state.selection)!;
    const tr = selectColumn(place, from, editor.state.tr);
    editor.view.dispatch(moveSelectedColumns(editor, place, tr.selection as CellSelection, to, tr));
    expect(order(editor.getHTML())).toEqual(left);
  });
});
