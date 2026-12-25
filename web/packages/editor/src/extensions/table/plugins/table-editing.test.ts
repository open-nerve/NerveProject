/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { TableMap } from "@tiptap/pm/tables";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createEditor, destroyEditors, tableRows, typeText } from "../../../editor-test-fixture";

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

const rows = (...lines: string[]) =>
  `<table><tbody>${lines
    .map((line) => line.split(" ").filter(Boolean))
    .map((cells) => `<tr>${cells.map((cell) => `<td><p>${cell}</p></td>`).join("")}</tr>`)
    .join("")}</tbody></table>`;

const press = (label: string) => (editor: Editor) => {
  const onError = vi.fn();
  window.addEventListener("error", onError);
  const button = editor.view.dom.querySelector(`button[aria-label="${label}"]`)!;
  button.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
  document.dispatchEvent(new MouseEvent("mouseup"));
  window.removeEventListener("error", onError);
  expect(onError).not.toHaveBeenCalled();
};
const tab = (editor: Editor) => {
  editor.view.dom.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));
};
const caretIn = (editor: Editor, text: string) => {
  let at = 0;
  editor.state.doc.descendants((node, pos) => {
    if (node.isText && node.text === text) at = pos + text.length;
  });
  editor.commands.setTextSelection(at);
};

describe("a change of the rows or columns of a table that lacks cells", () => {
  const WAYS: { way: string; run: (editor: Editor) => void; left: string[] }[] = [
    { way: "a row above", run: (editor) => editor.commands.addRowBefore(), left: ["a b c", "_ _ _", "d e _"] },
    { way: "a row below", run: (editor) => editor.commands.addRowAfter(), left: ["a b c", "d e _", "_ _ _"] },
    { way: "a column before", run: (editor) => editor.commands.addColumnBefore(), left: ["a _ b c", "d _ e _"] },
    { way: "a column after", run: (editor) => editor.commands.addColumnAfter(), left: ["a b _ c", "d e _ _"] },
    { way: "a header row", run: (editor) => editor.commands.toggleHeaderRow(), left: ["#a #b #c", "d e _"] },
    { way: "a header column", run: (editor) => editor.commands.toggleHeaderColumn(), left: ["#a b c", "#d e _"] },
    { way: "the button for columns", run: press("Insert columns"), left: ["a b c _", "d e _ _"] },
    { way: "the button for rows", run: press("Insert rows"), left: ["a b c", "d e _", "_ _ _"] },
  ];

  it.each(WAYS)("makes it whole first, as one change: $way", async ({ run, left }) => {
    const editor = await createEditor({ content: rows("a b c", "d e") });
    caretIn(editor, "e");
    const onUpdate = vi.fn();
    editor.on("update", onUpdate);
    run(editor);
    expect(tableRows(editor)).toEqual(left);
    expect(onUpdate).toHaveBeenCalledOnce();
    expect(editor.state.selection.$from.parent.textContent).toBe("e");
    editor.commands.undo();
    expect(tableRows(editor)).toEqual(["a b c", "d e"]);
    expect(editor.can().undo()).toBe(false);
  });

  it.each(WAYS)("does nothing where too many are missing: $way", async ({ run }) => {
    const editor = await createEditor({ content: lackingOne(301) });
    // in the last row
    editor.commands.setTextSelection(editor.state.doc.firstChild!.nodeSize - 4);
    const { doc } = editor.state;
    run(editor);
    expect(editor.state.doc.eq(doc)).toBe(true);
  });

  it("goes to the cell that the last row lacks with Tab, and then to a new row", async () => {
    const editor = await createEditor({ content: rows("a b c", "d e") });
    caretIn(editor, "e");
    tab(editor);
    typeText(editor, "f");
    expect(tableRows(editor)).toEqual(["a b c", "d e f"]);
    tab(editor);
    typeText(editor, "g");
    expect(tableRows(editor)).toEqual(["a b c", "d e f", "g _ _"]);
  });

  it("stays as it is when Tab goes to a cell that is there", async () => {
    const editor = await createEditor({ content: rows("a b c", "d e", "f g h") });
    const { doc } = editor.state;
    caretIn(editor, "e");
    tab(editor);
    expect(editor.state.selection.$from.parent.textContent).toBe("f");
    expect(editor.state.doc.eq(doc)).toBe(true);
  });

  it("leaves each column where it is when the first row lacks a cell", async () => {
    const editor = await createEditor({ content: rows("a b", "c d e") });
    caretIn(editor, "b");
    editor.commands.addColumnAfter();
    expect(tableRows(editor)).toEqual(["a b _ _", "c d _ e"]);
  });

  it("adds plain cells to a row that starts with a header", async () => {
    const editor = await createEditor({
      content:
        "<table><tbody><tr><th><p>a</p></th><td><p>b</p></td><td><p>c</p></td></tr><tr><th><p>d</p></th><td><p>e</p></td></tr></tbody></table>",
    });
    caretIn(editor, "e");
    editor.commands.addRowAfter();
    expect(tableRows(editor)).toEqual(["#a b c", "#d e _", "#_ _ _"]);
  });

  it.each([
    { more: "", left: ["_ a b", "_ d"] },
    { more: "<td><p>c</p></td>", left: ["_ a b c", "_ d _"] },
  ])("parts cells that overlap, and fills only what they leave: $left", async ({ more, left }) => {
    const editor = await createEditor({
      content: `<table><tbody><tr><td><p>a</p></td><td rowspan="2"><p>b</p></td>${more}</tr><tr><td colspan="2"><p>d</p></td></tr></tbody></table>`,
    });
    caretIn(editor, "a");
    editor.commands.addColumnBefore();
    expect(tableRows(editor)).toEqual(left);
  });

  it("does nothing to a table without a cell", async () => {
    const editor = await createEditor({ content: `${rows("", "")}<p>x</p>` });
    const { doc } = editor.state;
    press("Insert columns")(editor);
    press("Insert rows")(editor);
    expect(editor.state.doc.eq(doc)).toBe(true);
  });

  it("changes a long table in which only the widths differ", async () => {
    const cells = [100, 200].map((width) => `<td colwidth="${width}"><p>x</p></td>`.repeat(10));
    const editor = await createEditor({
      content: `<table><tbody>${cells
        .map((row) => `<tr>${row}</tr>`)
        .join("")
        .repeat(35)}</tbody></table>`,
    });
    expect(TableMap.get(editor.state.doc.firstChild!).problems!.length).toBeGreaterThan(300);
    editor.commands.setTextSelection(4);
    expect(editor.commands.addRowBefore()).toBe(true);
    expect(tableRows(editor).slice(0, 2)).toEqual(["_ _ _ _ _ _ _ _ _ _", "x x x x x x x x x x"]);
  });

  it("shows the cell that Tab goes to", async () => {
    const editor = await createEditor({ content: rows("a b c", "d e") });
    caretIn(editor, "e");
    const seen: boolean[] = [];
    editor.on("transaction", ({ transaction }) => seen.push(transaction.scrolledIntoView));
    tab(editor);
    expect(seen).toContain(true);
  });

  it("gives cells to a row that has none", async () => {
    const editor = await createEditor({ content: rows("a b", "") });
    caretIn(editor, "b");
    editor.commands.addColumnAfter();
    expect(tableRows(editor)).toEqual(["a b _", "_ _ _"]);
  });

  it("ends a merged cell with the table that it goes on below", async () => {
    const editor = await createEditor({
      content:
        '<table><tbody><tr><td rowspan="3"><p>a</p></td><td><p>b</p></td></tr><tr><td><p>c</p></td></tr></tbody></table>',
    });
    caretIn(editor, "a");
    editor.commands.addRowAfter();
    expect(tableRows(editor)).toEqual(["a b", "c", "_ _"]);
    expect(editor.state.doc.firstChild!.firstChild!.firstChild!.attrs.rowspan).toBe(2);
  });
});
