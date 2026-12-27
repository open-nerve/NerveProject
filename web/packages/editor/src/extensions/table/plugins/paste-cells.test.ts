/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Editor } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { TextSelection } from "@tiptap/pm/state";
import { CellSelection, TableMap } from "@tiptap/pm/tables";
import { afterEach, expect, it } from "vitest";
import { createEditor, destroyEditors, pasteText } from "../../../editor-test-fixture";

afterEach(() => {
  destroyEditors();
  document.body.replaceChildren();
});

/** A table as its rows look. A merged cell has its text in all places that it spans, and a header a #. */
const table = (...lines: string[]) => {
  const grid = lines.map((line) => line.split(" "));
  const seen = new Set<string>();
  const rows = grid.map((row) =>
    row.map((text, left) => {
      if (seen.has(text)) return "";
      seen.add(text);
      const colspan = row.filter((other) => other === text).length;
      const rowspan = grid.filter((other) => other[left] === text).length;
      const [tag, content] = text.startsWith("#") ? ["th", text.slice(1)] : ["td", text];
      return `<${tag} colspan="${colspan}" rowspan="${rowspan}" colwidth="${row.slice(left, left + colspan).map(() => 100)}"><p>${content}</p></${tag}>`;
    })
  );
  return `<table><tbody>${rows.map((cells) => `<tr>${cells.join("")}</tr>`).join("")}</tbody></table>`;
};

const find = (editor: Editor, of: (node: Node) => boolean) => {
  let at = -1;
  editor.state.doc.descendants((node, pos) => {
    if (at < 0 && of(node)) at = pos;
  });
  return at;
};
const cellOf = (editor: Editor, text: string) =>
  find(editor, (node) => /cell/.test(node.type.spec.tableRole ?? "") && node.textContent === text);

/** The same, read from the editor: an empty cell is _. */
const shown = (editor: Editor) => {
  const node = editor.state.doc.nodeAt(find(editor, ({ type }) => type.name === "table"))!;
  const { map, width, problems } = TableMap.get(node);
  expect(problems).toBeNull();
  const texts = map.map((at) => {
    const cell = node.nodeAt(at)!;
    expect(cell.attrs.colwidth?.length ?? 1).toBeLessThanOrEqual(cell.attrs.colspan);
    return `${cell.type.spec.tableRole === "header_cell" ? "#" : ""}${cell.textContent || "_"}`;
  });
  return Array.from({ length: map.length / width }, (_, row) => texts.slice(row * width, (row + 1) * width).join(" "));
};

const selected = (editor: Editor) => {
  const texts: string[] = [];
  (editor.state.selection as CellSelection).forEachCell((cell) => texts.push(cell.textContent));
  return texts.join(" ");
};

/** Pastes with the caret in a cell, or over all cells from one to another. What was there comes back with an undo. */
const paste = async (into: string[], at: string | [string, string], html: string) => {
  const editor = await createEditor({ content: `<p>text above</p>${table(...into)}<p>below</p>` });
  if (typeof at === "string") editor.commands.setTextSelection(cellOf(editor, at) + 2);
  else editor.commands.setCellSelection({ anchorCell: cellOf(editor, at[0]), headCell: cellOf(editor, at[1]) });
  const { doc } = editor.state;
  pasteText(editor, html, "text/html");
  const left = shown(editor);
  const cells = selected(editor);
  editor.commands.undo();
  expect(editor.state.doc.toJSON()).toEqual(doc.toJSON());
  return { left, cells };
};

it.each([
  { edge: "upper", into: ["a M b", "c M d", "e f g"], at: "c", left: ["a M b", "1 2 d", "e f g"] },
  { edge: "lower", into: ["a M b", "c M d", "e f g"], at: "a", left: ["1 2 b", "c _ d", "e f g"] },
  { edge: "left", into: ["M M a", "b c d"], at: "c", left: ["M M a", "b 1 2"] },
  { edge: "right", into: ["a b c", "d M M"], at: "d", left: ["a b c", "1 2 _"] },
  { edge: "upper and lower", into: ["a M", "b M", "c M", "d e"], at: "b", left: ["a M", "1 2", "c _", "d e"] },
  { edge: "upper and right", into: ["a M M", "b M M", "c d e"], at: "b", left: ["a M M", "1 2 _", "c d e"] },
])("parts a merged cell at the $edge edge of the cells that are pasted", async ({ into, at, left }) => {
  expect(await paste(into, at, table("1 2"))).toEqual({ left, cells: "1 2" });
});

it("parts each merged cell at an edge, though the first one begins further left", async () => {
  const { left } = await paste(["a b c", "M M N", "M M N"], "b", table("1 2", "3 4"));
  expect(left).toEqual(["a 1 2", "M 3 4", "_ _ _"]);
});

it.each([
  { pasted: ["1 X", "2 X"], at: "a", left: ["1 X c", "2 X f"], cells: "1 X 2" },
  { pasted: ["1", "X", "X"], at: "e", left: ["a b c", "d 1 f", "_ X _", "_ X _"], cells: "1 X" },
])("takes cells that end with a merged one: $pasted", async ({ pasted, at, left, cells }) => {
  expect(await paste(["a b c", "d e f"], at, table(...pasted))).toEqual({ left, cells });
});

it.each([
  { as: "too high", pasted: ["X 1", "X 2", "X 3"], left: ["X 1 c", "X 2 f", "g h i"] },
  { as: "too wide", pasted: ["X X X", "1 2 3"], left: ["X X c", "1 2 f", "g h i"] },
  { as: "too small", pasted: ["X"], left: ["X X c", "X X f", "g h i"] },
])("fits merged cells to the selected ones that are $as", async ({ pasted, left }) => {
  expect((await paste(["a b c", "d e f", "g h i"], ["a", "e"], table(...pasted))).left).toEqual(left);
});

it("repeats merged cells, and ends the last one with the selection", async () => {
  const { left } = await paste(["a b", "c d", "e f"], ["a", "f"], table("X 1", "X 2"));
  expect(left).toEqual(["X 1", "X 2", "X 1"]);
});

it("puts a text into each selected cell, and parts a merged one that goes on beyond them", async () => {
  const { left } = await paste(["a M", "b M", "c d"], ["b", "b"], "<p>1</p>");
  expect(left).toEqual(["a M", "1 M", "c d"]);
  expect((await paste(["a b M", "c d M", "e f g"], ["a", "d"], "<p>1</p>")).left).toEqual(["1 1 M", "1 1 M", "e f g"]);
});

it("goes on with a row and a column of headers where the table grows", async () => {
  const { left } = await paste(["#a #b", "#c d"], "d", table("1 2", "3 4"));
  expect(left).toEqual(["#a #b #_", "#c 1 2", "#_ 3 4"]);
});

const FIRST = table("a b", "c d");
const SECOND = table("e f", "g h");
const NESTED = `<table><tbody><tr><td><p>out</p>${table("in ner")}</td></tr></tbody></table>`;
const LACKING = "<table><tbody><tr><td><p>a</p></td><td><p>b</p></td></tr><tr><td><p>c</p></td></tr></tbody></table>";
it.each([
  {
    of: "text above a table into a cell",
    content: `<p>above</p>${FIRST}`,
    from: "above",
    to: "b",
    left: ["aX|c|d", "aX|Y|c|d", "a|1|2|||c|d"],
  },
  {
    of: "text below a table into a cell",
    content: `${FIRST}<p>below</p>`,
    from: "below",
    to: "b",
    left: ["a|bXelow", "a|bX|Yelow", "a|b|1|2|elow"],
  },
  {
    of: "one table into another",
    content: `${FIRST}<p>between</p>${SECOND}`,
    from: "a",
    to: "h",
    left: ["aX", "aX|Y", "a|1|2"],
  },
  {
    of: "a table that lacks cells into another",
    content: `${LACKING}<p>between</p>${SECOND}`,
    from: "a",
    to: "h",
    left: ["aX", "aX|Y", "a|1|2"],
  },
  { of: "a cell into the table in it", content: NESTED, from: "out", to: "ner", left: ["oXer", "oX|Yer", "o|1|2|er"] },
  {
    of: "a table into the cell around it",
    content: NESTED,
    from: "ner",
    to: "out",
    left: ["oXer", "oX|Yer", "o|1|2|er"],
  },
])("replaces what is selected from $of as it does any text", async ({ content, from, to, left }) => {
  const pasted = async (clip: string, type?: string) => {
    const editor = await createEditor({ content });
    const textAt = (text: string) => find(editor, (node) => node.text === text) + 1;
    editor.view.dispatch(
      editor.state.tr.setSelection(TextSelection.create(editor.state.doc, textAt(from), textAt(to)))
    );
    const { doc } = editor.state;
    // which is not left to the browser
    expect(pasteText(editor, clip, type)).toBe(true);
    const { doc: after } = editor.state;
    after.check();
    editor.commands.undo();
    expect(editor.state.doc.toJSON()).toEqual(doc.toJSON());
    return after.textBetween(0, after.content.size, "|");
  };
  expect([
    await pasted("X"),
    await pasted("<h2>X</h2><p>Y</p>", "text/html"),
    await pasted(table("1 2"), "text/html"),
  ]).toEqual(left);
});
