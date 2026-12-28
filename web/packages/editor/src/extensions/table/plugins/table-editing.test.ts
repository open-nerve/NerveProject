/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Editor } from "@tiptap/core";
import { closeHistory, redoDepth, undoDepth } from "@tiptap/pm/history";
import { TextSelection } from "@tiptap/pm/state";
import { CellSelection, TableMap } from "@tiptap/pm/tables";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getDocumentHTML } from "@/extensions/stored-html";
import { replaceDocument } from "@/helpers/replace-document";
import { createEditor, destroyEditors, pasteText, tableRows, typeText } from "../../../editor-test-fixture";
import { selectRow } from "../table/utilities/helpers";
import { selectByHandle } from "./drag-handles/utils";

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

it.each([
  { short: ["a b", "c d e"], whole: ["a b _", "cx d e"] },
  { short: ["a b c", "d e", "f g"], whole: ["a b cx", "d e _", "f g _"] },
])("leaves the cells of a short row in their columns: $short", async ({ short, whole }) => {
  const editor = await createEditor({ content: rows(...short) });
  caretIn(editor, "c");
  typeText(editor, "x");
  expect(tableRows(editor)).toEqual(whole);
  editor.commands.undo();
  expect(tableRows(editor)).toEqual(short);
  // after this one there is nothing to redo any more
  caretIn(editor, "c");
  typeText(editor, "x");
  expect(tableRows(editor)).toEqual(whole);
});

it.each([
  { short: ["#a #b #c", "#d", "#e f g"], whole: ["#ax #b #c", "#d _ _", "#e f g"] },
  { short: ["#a #b", "c d e"], whole: ["#ax #b #_", "c d e"] },
  { short: ["#a b c", "#d", ""], whole: ["#ax b c", "#d _ _", "#_ _ _"] },
  { short: ["#a b", "c d e"], whole: ["#ax b _", "c d e"] },
  // a row of headers says nothing about the columns below it
  { short: ["#a #b", ""], whole: ["#ax #b", "_ _"] },
  { short: ["#a #b", "", "#c d"], whole: ["#ax #b", "#_ _", "#c d"] },
  { short: ["#a #b", "", "#c d", "e f", "#g h"], whole: ["#ax #b", "_ _", "#c d", "e f", "#g h"] },
  { short: ["", "a b"], whole: ["_ _", "ax b"] },
])("fills a gap with a header only in a row or a column of headers: $short", async ({ short, whole }) => {
  const editor = await createEditor({ content: rows(...short) });
  caretIn(editor, "a");
  typeText(editor, "x");
  expect(tableRows(editor)).toEqual(whole);
});

// It keeps the cells that it was given, but nobody is to be asked about them, and they are not saved on their own.
describe("a table that was opened without some of its cells, once the letter typed in it is gone again", () => {
  const SHORT = rows("a b", "c d e");
  it.each([
    { what: "a table", content: SHORT },
    {
      what: "the second of two, in a callout",
      content: `${SHORT}<div data-block-type="callout-component">${SHORT}</div>`,
    },
    {
      what: "one in the cell of another",
      content: `<table><tbody><tr><td><p>f</p></td></tr><tr><td>${SHORT}</td><td></td></tr></tbody></table>`,
    },
    {
      what: "one with cells that go on below it",
      content: '<table><tbody><tr><td rowspan="9">c</td><td>d</td></tr></tbody></table>',
    },
    {
      what: "one with columns that are not as wide in each row",
      content: '<table><tbody><tr><td colwidth="90">c</td></tr><tr><td>d</td></tr></tbody></table>',
    },
    { what: "one that lacks too many", content: lackingOne(301).replace("x", "c") },
  ])("is as it was opened, to the letter: $what", async ({ content }) => {
    const editor = await createEditor({ content });
    const opened = editor.state.doc;
    let caret = 0;
    opened.descendants((node, pos) => {
      if (node.text === "c") caret = pos + 1;
    });
    type(editor, caret, "x");
    expect(getDocumentHTML(editor)).toBe(editor.getHTML());
    const { from } = editor.state.selection;
    editor.commands.deleteRange({ from: from - 1, to: from });
    expect(getDocumentHTML(editor)).toBe(content);
    editor.commands.undo();
    expect([editor.state.doc.eq(opened), getDocumentHTML(editor)]).toEqual([true, content]);
  });

  it.each<{ what: string; change: (editor: Editor) => void }>([
    { what: "a letter less", change: (editor) => editor.commands.deleteRange({ from: 4, to: 5 }) },
    { what: "a row more", change: (editor) => editor.chain().setTextSelection(4).addRowAfter().run() },
    { what: "a header row", change: (editor) => editor.chain().setTextSelection(4).toggleHeaderRow().run() },
    {
      what: "another colour",
      change: (editor) => editor.chain().setTextSelection(4).updateAttributes("tableCell", { background: "red" }).run(),
    },
    { what: "a letter typed below it", change: (editor) => type(editor, editor.state.doc.content.size - 1, "x") },
    {
      what: "a text typed over it",
      change: (editor) => {
        editor.commands.setNodeSelection(0);
        typeText(editor, "x");
      },
    },
    {
      what: "what was below it in its place, and another text below that",
      change: ({ state: { doc, tr }, view }) =>
        view.dispatch(tr.insert(doc.content.size, doc.lastChild!).delete(0, doc.firstChild!.nodeSize)),
    },
    { what: "nothing below it", change: (editor) => editor.commands.deleteRange({ from: 31, to: 34 }) },
  ])("has changed with $what", async ({ change }) => {
    const editor = await createEditor({ content: `${SHORT}<p>f</p>` });
    const opened = editor.state.doc;
    change(editor);
    expect(editor.state.doc.eq(opened)).toBe(false);
    expect(getDocumentHTML(editor)).toBe(editor.getHTML());
  });
});

it("makes a table within a cell of another whole, too", async () => {
  const inner = rows("a b", "c d e");
  const editor = await createEditor({
    content: `<table><tbody><tr><td><p>f</p></td></tr><tr><td>${inner}</td><td><p>g</p></td></tr></tbody></table>`,
  });
  caretIn(editor, "c");
  typeText(editor, "x");
  const texts = [...editor.view.dom.querySelectorAll("table table tr")].map((row) =>
    [...row.querySelectorAll("p")].map((cell) => cell.textContent || "_").join(" ")
  );
  expect(texts).toEqual(["a b _", "cx d e"]);
  expect(TableMap.get(editor.state.doc.firstChild!).problems).toBeNull();
});

it("leaves nothing of a pasted table that has no cells", async () => {
  const editor = await createEditor({ content: "<p>x</p>" });
  editor.commands.setTextSelection(2);
  editor.commands.insertContent("<table><tbody><tr></tr></tbody></table><p>y</p>");
  expect(editor.view.dom.querySelector("table")).toBeNull();
  expect(editor.state.doc.textContent).toBe("xy");
});

it("makes another table whole next to one that needs too much", async () => {
  const editor = await createEditor({ content: `${lackingOne(301)}${lackingOne(1)}` });
  type(editor, tables(editor)[1]!.start, "a");
  expect(tables(editor).map(({ lacks }) => lacks)).toEqual([301, 0]);
});

// Both make the history shorter, as an undo does.
it("makes a table whole at the change that the history gets too long with", async () => {
  const editor = await createEditor({ content: `<p>x</p>${lackingOne(1)}` });
  // each of them is one to undo
  for (let i = 0; i < 120; i++) editor.view.dispatch(closeHistory(editor.state.tr.insertText("a", 1)));
  const depth = undoDepth(editor.state);
  type(editor, tables(editor)[0]!.start, "a");
  expect(undoDepth(editor.state)).toBeLessThan(depth);
  expect(tables(editor)[0]!.lacks).toBe(0);
});

it("makes the tables of a document whole that is put in place of one with changes", async () => {
  const editor = await createEditor({ content: "<p>x</p>" });
  type(editor, 1, "a");
  replaceDocument(editor, lackingOne(1), false);
  expect(editor.can().undo()).toBe(false);
  expect(tables(editor)[0]!.lacks).toBe(0);
  // which is no change of that document
  expect(getDocumentHTML(editor)).toBe(lackingOne(1));
});

it("makes a table whole after an undo, at a change that is none for the history", async () => {
  const editor = await createEditor({ content: `<p>x</p>${lackingOne(1)}` });
  type(editor, 1, "a");
  editor.commands.undo();
  editor.view.dispatch(editor.state.tr.insertText("a", tables(editor)[0]!.start).setMeta("addToHistory", false));
  expect(redoDepth(editor.state)).toBe(1);
  expect(tables(editor)[0]!.lacks).toBe(0);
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

/** Written as tableRows reads them: a header has a #. */
const rows = (...lines: string[]) =>
  `<table><tbody>${lines
    .map((line) => line.split(" ").filter(Boolean))
    .map((cells) =>
      cells.map((cell) => (cell.startsWith("#") ? `<th><p>${cell.slice(1)}</p></th>` : `<td><p>${cell}</p></td>`))
    )
    .map((cells) => `<tr>${cells.join("")}</tr>`)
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
const key = (editor: Editor, name: string, shiftKey = false) => {
  editor.view.dom.dispatchEvent(new KeyboardEvent("keydown", { key: name, shiftKey, bubbles: true, cancelable: true }));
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
    key(editor, "Tab");
    typeText(editor, "f");
    expect(tableRows(editor)).toEqual(["a b c", "d e f"]);
    key(editor, "Tab");
    typeText(editor, "g");
    expect(tableRows(editor)).toEqual(["a b c", "d e f", "g _ _"]);
  });

  it("stays as it is when Tab goes to a cell that is there", async () => {
    const editor = await createEditor({ content: rows("a b c", "d e", "f g h") });
    const { doc } = editor.state;
    caretIn(editor, "e");
    key(editor, "Tab");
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
    key(editor, "Tab");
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

const cellOf = (editor: Editor, text: string) => {
  let at = 0;
  editor.state.doc.descendants((node, pos) => {
    if (node.isText && node.text === text) at = pos - 2;
  });
  return at;
};

const selectCells = (editor: Editor, from: string, to: string) => {
  const { doc, tr } = editor.state;
  editor.view.dispatch(tr.setSelection(CellSelection.create(doc, cellOf(editor, from), cellOf(editor, to))));
};

describe("a selection of cells with a missing one among them", () => {
  const selected = (editor: Editor) => {
    const texts: string[] = [];
    (editor.state.selection as CellSelection).forEachCell((cell) => texts.push(cell.textContent || "_"));
    return texts.join(" ");
  };

  it("has that cell, and no row of the table", async () => {
    const editor = await createEditor({ content: rows("a b c", "d e", "f g h") });
    const onUpdate = vi.fn();
    editor.on("update", onUpdate);
    selectCells(editor, "h", "c");
    expect(selected(editor)).toBe("c _ h");
    // nothing that the user has done to the text
    expect(onUpdate).not.toHaveBeenCalled();
    expect(editor.can().undo()).toBe(false);
    key(editor, "Backspace");
    expect(tableRows(editor)).toEqual(["a b _", "d e _", "f g _"]);
  });

  it("is one of a single cell when a key leads to the missing one, which is there then", async () => {
    const editor = await createEditor({ content: rows("a b c", "d e", "f g h") });
    selectCells(editor, "e", "e");
    key(editor, "ArrowRight", true);
    expect(selected(editor)).toBe("e");
    key(editor, "ArrowRight", true);
    expect(selected(editor)).toBe("e _");
  });

  it.each([
    { from: "b", to: "g", all: "b e g" },
    { from: "b", to: "c", all: "b c" },
  ])("does not fill a table for cells that are all there: $all", async ({ from, to, all }) => {
    const editor = await createEditor({ content: rows("a b c", "d e", "f g h") });
    const { doc } = editor.state;
    selectCells(editor, from, to);
    expect(selected(editor)).toBe(all);
    expect(editor.state.doc.eq(doc)).toBe(true);
  });

  it("changes nothing in a text that is only read, and is one of a single cell there", async () => {
    const editor = await createEditor({ content: rows("a b c", "d e", "f g h"), editable: false });
    const { doc } = editor.state;
    selectCells(editor, "c", "h");
    expect(selected(editor)).toBe("c");
    selectCells(editor, "b", "g");
    expect(selected(editor)).toBe("b e g");
    expect(editor.state.doc).toBe(doc);
  });

  it("is one of a single cell where too many are missing", async () => {
    const editor = await createEditor({ content: rows("a b c", ...Array.from({ length: 301 }, () => "x y"), "f g h") });
    const { doc } = editor.state;
    selectCells(editor, "c", "h");
    expect(selected(editor)).toBe("c");
    key(editor, "Backspace");
    expect(tableRows(editor).filter((row) => row !== "x y")).toEqual(["a b _", "f g h"]);
    expect(editor.state.doc.firstChild!.childCount).toBe(doc.firstChild!.childCount);
  });
});

describe("a table that is made whole after an undo, by something that is no step of the history", () => {
  const SHORT = ["a b", "c d e"];
  const FILLS: { by: string; fill: (editor: Editor) => void }[] = [
    { by: "a selection of cells", fill: (editor) => void selectCells(editor, "b", "e") },
    {
      by: "the handle of a row",
      fill: (editor) => void selectByHandle(editor, selectRow, 0),
    },
    {
      by: "a change that is not to be undone",
      fill: (editor) => editor.view.dispatch(editor.state.tr.insertText("z", 4).setMeta("addToHistory", false)),
    },
  ];
  const REDOS: { by: string; run: (editor: Editor) => void }[] = [
    { by: "the key", run: (editor) => void editor.commands.redo() },
    {
      by: "the menu of the browser",
      run: (editor) => {
        const event = new Event("beforeinput", { bubbles: true, cancelable: true });
        editor.view.dom.dispatchEvent(Object.assign(event, { inputType: "historyRedo" }));
      },
    },
  ];
  const bare = (editor: Editor) => tableRows(editor).map((row) => row.replace("z", ""));

  describe.each(REDOS)("gets each cell once when a redo by $by brings them, too", ({ run }) => {
    it.each(FILLS)("after $by", async ({ fill }) => {
      const editor = await createEditor({ content: rows(...SHORT) });
      caretIn(editor, "c");
      typeText(editor, "x");
      editor.view.dispatch(closeHistory(editor.state.tr));
      typeText(editor, "y");
      editor.commands.undo();
      editor.commands.undo();
      expect(tableRows(editor)).toEqual(SHORT);
      fill(editor);
      expect(bare(editor)).toEqual(["a b _", "c d e"]);

      run(editor);
      expect(bare(editor)).toEqual(["a b _", "cx d e"]);
      run(editor);
      expect(bare(editor)).toEqual(["a b _", "cxy d e"]);
      editor.commands.undo();
      editor.commands.undo();
      expect(bare(editor)).toEqual(SHORT);
      run(editor);
      run(editor);
      expect(bare(editor)).toEqual(["a b _", "cxy d e"]);
      expect(editor.can().redo()).toBe(false);
    });
  });

  // Taking the cells back leaves a table that lacks some, in which prosemirror-tables cannot follow whole rows or columns.
  it.each(REDOS)("is done again by $by with all cells selected, where merged ones overlap", async ({ run }) => {
    const content =
      '<table><tbody><tr><td><p>a</p></td><td rowspan="2"><p>b</p></td></tr>' +
      '<tr><td colspan="2"><p>c</p></td><td><p>d</p></td></tr></tbody></table>';
    const editor = await createEditor({ content });
    caretIn(editor, "a");
    typeText(editor, "x");
    const done = tableRows(editor);
    editor.commands.undo();
    selectCells(editor, "d", "a");
    run(editor);
    expect(tableRows(editor)).toEqual(done);
    expect(done[0]).toContain("ax");
    editor.commands.undo();
    run(editor);
    expect(tableRows(editor)).toEqual(done);
  });

  it("keeps the cells when an earlier change is undone and done again, and what comes then", async () => {
    const editor = await createEditor({ content: `<p>text</p>${rows(...SHORT)}` });
    editor.commands.insertContentAt(1, "1");
    editor.view.dispatch(closeHistory(editor.state.tr));
    caretIn(editor, "c");
    typeText(editor, "x");
    editor.commands.undo();
    selectCells(editor, "b", "e");
    editor.commands.undo();
    expect(editor.state.doc.firstChild!.textContent).toBe("text");
    editor.commands.redo();
    expect(editor.state.doc.firstChild!.textContent).toBe("1text");
    editor.commands.redo();
    expect(tableRows(editor)).toEqual(["a b _", "cx d e"]);
    editor.state.doc.check();
  });

  it("keeps the cells when the user goes on with something else", async () => {
    const editor = await createEditor({ content: rows(...SHORT) });
    caretIn(editor, "c");
    typeText(editor, "x");
    editor.commands.undo();
    selectCells(editor, "b", "e");
    caretIn(editor, "a");
    typeText(editor, "x");
    expect(editor.can().redo()).toBe(false);
    editor.commands.undo();
    expect(editor.commands.redo()).toBe(true);
    expect(tableRows(editor)).toEqual(["ax b _", "c d e"]);
  });
});

/** The first rows of a table on a web page, copied without the last ones that its first cell goes on to. */
const partOf = (...more: string[]) =>
  `<table><tbody><tr><td rowspan="3"><p>1</p></td>${more.join("</tr><tr>")}</tr></tbody></table>`;

describe("cells that are pasted into others", () => {
  const paste = async (into: string[], at: string, html: string) => {
    const editor = await createEditor({ content: rows(...into) });
    caretIn(editor, at);
    pasteText(editor, html, "text/html");
    return editor;
  };

  it.each([
    { html: partOf(), left: ["a b 1", "d e f"] },
    { html: partOf("<td><p>2</p></td>", "<td><p>3</p></td>"), left: ["a b 1 2", "d e 3"] },
  ])("end where the table that they come from does: $left", async ({ html, left }) => {
    const editor = await paste(["a b c", "d e f"], "c", html);
    expect(tableRows(editor)).toEqual(left);
    expect(TableMap.get(editor.state.doc.firstChild!).problems).toBeNull();
    editor.commands.undo();
    expect(tableRows(editor)).toEqual(["a b c", "d e f"]);
  });

  it("go to the place of the caret in a table that lacks cells", async () => {
    const editor = await paste(["a b", "c d e"], "b", rows("1", "2"));
    expect(tableRows(editor)).toEqual(["a 1 _", "c 2 e"]);
    editor.commands.undo();
    expect(tableRows(editor)).toEqual(["a b", "c d e"]);
  });

  it("still go into a table that lacks too many", async () => {
    const editor = await paste([...Array.from({ length: 301 }, () => "x"), "a b c"], "b", rows("1 2"));
    expect(tableRows(editor).at(-1)).toBe("a 1 2");
  });

  it("are taken as they come from a table that lacks too many, but for how far down they go", async () => {
    const short = Array.from({ length: 301 }, () => "<td><p>x</p></td>");
    const html = partOf("<td><p>2</p></td><td><p>3</p></td>", ...short).replace('"3"', '"400"');
    const editor = await paste(["a"], "a", html);
    expect(tableRows(editor).slice(0, 2)).toEqual(["1 2 3", "x _"]);
    expect(editor.state.doc.firstChild!.childCount).toBe(302);
  });

  // The editor copies the cells that are selected as rows, and a page's own scripts may put either on the clipboard.
  it.each([
    { of: "rows", html: '<tr><td rowspan="400">1</td><td>2</td></tr>', left: ["a 1 2", "d e f"] },
    { of: "rows", html: '<tr><td rowspan="9">1</td><td>2</td></tr><tr><td>3</td></tr>', left: ["a 1 2", "d 3"] },
    { of: "a cell", html: '<td rowspan="400">1</td>', left: ["a 1 c", "d e f"] },
  ])("end with their own rows where $of come without a table: $html", async ({ html, left }) => {
    const editor = await paste(["a b c", "d e f"], "b", html);
    expect(tableRows(editor)).toEqual(left);
    expect(TableMap.get(editor.state.doc.firstChild!).problems).toBeNull();
  });

  it("are no matter of a text that is pasted", async () => {
    const editor = await paste(["a b", "c d e"], "b", "<p>1</p>");
    expect(tableRows(editor)).toEqual(["a b1 _", "c d e"]);
  });
});
