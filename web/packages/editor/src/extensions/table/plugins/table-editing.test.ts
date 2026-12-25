/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { TableMap } from "@tiptap/pm/tables";
import { afterEach, expect, it } from "vitest";
import { createEditor, destroyEditors, typeText } from "../../../editor-test-fixture";

afterEach(() => {
  destroyEditors();
  document.body.replaceChildren();
});

const table = (first: string, rows: number) =>
  `<table><tbody><tr>${first}</tr>${"<tr><td><p>x</p></td></tr>".repeat(rows)}</tbody></table>`;

/** Each row but the first lacks one cell, or as many as the first cell is wider than one. */
const lackingOne = (rows: number) => table("<td><p>x</p></td><td><p>x</p></td>", rows);
const lacking = (rows: number, columns: number) => table(`<td colspan="${columns + 1}"><p>x</p></td>`, rows);

const tables = (editor: Editor) => {
  const found: { lacks: number; start: number }[] = [];
  editor.state.doc.forEach((node, pos) => {
    if (node.type.name !== "table") return;
    const problems = TableMap.get(node).problems ?? [];
    // into the table, its first row, that row's first cell, and the paragraph in it
    found.push({ lacks: problems.reduce((sum, problem) => sum + ("n" in problem ? problem.n : 0), 0), start: pos + 4 });
  });
  return found;
};

const type = (editor: Editor, at: number, text: string) => {
  editor.commands.setTextSelection(at);
  typeText(editor, text);
};

it.each([
  { needs: "300 steps", content: lackingOne(300) },
  { needs: "10,000 cells", content: lacking(10, 1000) },
])("makes a table whole when it is edited, up to $needs", async ({ content }) => {
  const editor = await createEditor({ content });
  expect(tables(editor)[0]!.lacks).toBeGreaterThan(0);
  type(editor, 4, "ab");
  expect(tables(editor)).toEqual([{ lacks: 0, start: 4 }]);
  expect(editor.state.doc.firstChild!.firstChild!.firstChild!.textContent).toBe("abx");
});

it.each([
  { needs: "300 steps", content: lackingOne(301) },
  { needs: "10,000 cells", content: lacking(10, 1001) },
])("leaves a table as it is that needs more than $needs, and types in it", async ({ content }) => {
  const editor = await createEditor({ content });
  const [before] = tables(editor);
  const html = editor.getHTML();
  type(editor, 4, "ab");
  expect(tables(editor)).toEqual([before]);
  expect(editor.getHTML()).toBe(html.replace(">x<", ">abx<"));
  editor.state.doc.check();
});

it("makes another table whole next to one that needs too much", async () => {
  const editor = await createEditor({ content: `${lackingOne(301)}${lackingOne(1)}` });
  type(editor, tables(editor)[1]!.start, "a");
  expect(tables(editor).map(({ lacks }) => lacks)).toEqual([301, 0]);
});

it("counts the repairs of all tables that a change brings together", async () => {
  const editor = await createEditor({ content: "<p>x</p>" });
  editor.commands.insertContentAt(0, lackingOne(100).repeat(4));
  expect(tables(editor).map(({ lacks }) => lacks)).toEqual([100, 100, 100, 100]);
  type(editor, tables(editor)[2]!.start, "a");
  expect(tables(editor).map(({ lacks }) => lacks)).toEqual([100, 100, 0, 100]);
});

// prosemirror-tables takes the blocks behind more than two that are gone for changed ones
it("leaves such a table as it is when blocks before it are deleted", async () => {
  const editor = await createEditor({ content: `${"<p>x</p>".repeat(5)}${lackingOne(301)}` });
  editor.commands.deleteRange({ from: 0, to: 12 });
  expect(editor.state.doc.childCount).toBe(2);
  expect(tables(editor)[0]!.lacks).toBe(301);
});

it("keeps the selection within a cell in such a table, too", async () => {
  const editor = await createEditor({ content: lackingOne(301) });
  const { tr } = editor.state;
  tr.insertText("a", 4);
  // from the start of the first cell to that of the second
  editor.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, 4, 10)));
  const { from, to } = editor.state.selection;
  expect(editor.state.doc.textBetween(from, to, "|")).toBe("ax");
});

// The commands for rows and columns look for cells where such a table has none, and take the row there for one.
it.each([
  { what: "is made whole", rows: 1 },
  { what: "is left as it is", rows: 301 },
])("does not put a row into a row of a table that $what", async ({ rows }) => {
  const editor = await createEditor({ content: lackingOne(rows) });
  const { doc } = editor.state;
  // into the last row, which lacks a cell
  editor.commands.setTextSelection(doc.firstChild!.nodeSize - 4);
  expect(() => editor.commands.addRowAfter()).toThrow("Invalid content for node tableRow");
  expect(editor.state.doc.eq(doc)).toBe(true);
});
