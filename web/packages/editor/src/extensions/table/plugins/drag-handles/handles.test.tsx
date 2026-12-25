/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Editor } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { TableMap } from "@tiptap/pm/tables";
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EditorContentWrapper } from "@/components/editors/editor-content";
import { createEditor, destroyEditors, selectBars, tableRows, typeText } from "../../../../editor-test-fixture";
import { findTable, getSelectedColumns, getSelectedRows } from "../../table/utilities/helpers";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let editor: Editor;

afterEach(async () => {
  await act(async () => root.unmount());
  destroyEditors();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

/** The caret is where the bar is, or at a place in a document that nothing is to be changed in. */
const show = async (content: string, caret?: number) => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  editor = await createEditor({ content });
  const host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => root.render(<EditorContentWrapper editor={editor} id="table" />));
  await act(async () => void (caret ? editor.commands.setTextSelection(caret) : selectBars(editor)));
};

const handles = (kind: "row" | "column") => [
  ...editor.view.dom.querySelectorAll<HTMLButtonElement>(`button[aria-label="Table ${kind} options"]`),
];
const row = (...cells: string[]) => `<tr>${cells.join("")}</tr>`;
const td = (text: string, span = "") => `<td${span}><p>${text}</p></td>`;
const table = (...rows: string[]) => `<table><tbody>${rows.join("")}</tbody></table>`;

it("draws the handles of all rows at once, and those of all columns", async () => {
  await show(
    table(row(td("a|"), td("b"), td("c")), ...Array.from({ length: 19 }, () => row(td("a"), td("b"), td("c"))))
  );
  expect([handles("row").length, handles("column").length]).toEqual([20, 3]);
  // what TipTap draws one after the other, going through all of it each time
  const { contentComponent } = editor as unknown as { contentComponent: { getSnapshot: () => object } };
  expect(Object.keys(contentComponent.getSnapshot())).toHaveLength(2);
});

describe("with merged cells in the first row and column", () => {
  const MERGED = table(
    row(td("a|", " colspan='2'"), td("b")),
    row(td("c", " rowspan='2'"), td("d"), td("e")),
    row(td("f"), td("g")),
    row(td("h"), td("i"), td("j"))
  );

  it("has one handle for each cell there, and keeps it while the user types and moves", async () => {
    await show(MERGED);
    const before = [...handles("row"), ...handles("column")];
    expect([handles("row").length, handles("column").length]).toEqual([3, 2]);
    await act(async () => typeText(editor, "x"));
    await act(async () => editor.commands.setTextSelection(editor.state.selection.from + 6));
    await act(async () => typeText(editor, "y"));
    expect(editor.state.doc.textContent).toContain("y");
    expect([...handles("row"), ...handles("column")]).toEqual(before);
    before.forEach((button, index) => expect([...handles("row"), ...handles("column")][index]).toBe(button));
  });

  it.each([
    { kind: "row" as const, index: 1, selected: [1, 2] },
    { kind: "column" as const, index: 0, selected: [0, 1] },
  ])("has the handle of a merged cell select all that it spans: $kind", async ({ kind, index, selected }) => {
    await show(MERGED);
    await act(async () => handles(kind)[index]!.click());
    const { selection } = editor.state;
    const map = TableMap.get(findTable(selection)!.node);
    expect(kind === "row" ? getSelectedRows(selection, map) : getSelectedColumns(selection, map)).toEqual(selected);
  });
});

it("has a handle for a row that is added, and none for one that is deleted", async () => {
  await show(table(row(td("a|"), td("b")), row(td("c"), td("d"))));
  await act(async () => editor.commands.addRowAfter());
  expect(handles("row")).toHaveLength(3);
  await act(async () => handles("row")[0]!.click());
  await act(async () => editor.commands.deleteRow());
  expect(editor.view.dom.querySelectorAll("tr")).toHaveLength(2);
  expect(handles("row")).toHaveLength(2);
  expect(handles("column")).toHaveLength(2);
});

it("keeps the handles when a plugin is added, and all plugins begin anew", async () => {
  await show(table(row(td("a|"), td("b")), row(td("c"), td("d"))));
  await act(async () => editor.registerPlugin(new Plugin({ key: new PluginKey("later") })));
  expect([handles("row").length, handles("column").length]).toEqual([2, 2]);
});

it("has no handle for a row without cells", async () => {
  await show(table(row(td("a"), td("b")), row()), 4);
  expect([handles("row").length, handles("column").length]).toEqual([1, 2]);
});

it("has the handles in the table that the caret goes to", async () => {
  const small = table(row(td("a"), td("b")), row(td("c"), td("d")));
  await show(`${small}<p></p>${small}`, 4);
  const [first, second] = editor.view.dom.querySelectorAll("table");
  expect(handles("row").every((button) => first!.contains(button))).toBe(true);
  await act(async () => editor.commands.setTextSelection(editor.state.doc.firstChild!.nodeSize + 2 + 4));
  expect([handles("row").length, handles("column").length]).toEqual([2, 2]);
  expect([...handles("row"), ...handles("column")].every((button) => second!.contains(button))).toBe(true);
});

describe("in a table that lacks cells", () => {
  const click = async (button: HTMLElement) => {
    await act(async () => {
      button.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
      window.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
      button.click();
    });
  };
  const choose = async (kind: "row" | "column", index: number, item: string) => {
    await click(handles(kind)[index]!);
    const buttons = [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')];
    await click(buttons.find(({ textContent }) => textContent === item)!);
  };
  const selected = () => [...editor.view.dom.querySelectorAll(".selectedCell")].map((cell) => cell.textContent || "_");
  const TWO_GAPS = table(
    row(td("a"), td("b"), td("c")),
    row(td("d"), td("e")),
    row(td("f"), td("g"), td("h")),
    row(td("i"), td("j"))
  );

  it.each([
    { kind: "row", index: 3, cells: ["i", "j", "_"] },
    { kind: "row", index: 1, cells: ["d", "e", "_"] },
    { kind: "column", index: 0, cells: ["a", "d", "f", "i"] },
    { kind: "column", index: 2, cells: ["c", "_", "h", "_"] },
  ] as const)("selects $kind $index and no other cell", async ({ kind, index, cells }) => {
    await show(TWO_GAPS, 4);
    const onUpdate = vi.fn();
    editor.on("update", onUpdate);
    await click(handles(kind)[index]!);
    expect(selected()).toEqual(cells);
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    // nothing that the user has done to the text
    expect(onUpdate).not.toHaveBeenCalled();
    expect(editor.can().undo()).toBe(false);
  });

  it.each([
    { kind: "row", index: 3, item: "Delete", left: ["a b c", "d e _", "f g h"] },
    { kind: "row", index: 3, item: "Clear contents", left: ["a b c", "d e _", "f g h", "_ _ _"] },
    { kind: "row", index: 3, item: "Duplicate", left: ["a b c", "d e _", "f g h", "i j _", "i j _"] },
    { kind: "row", index: 1, item: "Insert below", left: ["a b c", "d e _", "_ _ _", "f g h", "i j _"] },
    { kind: "column", index: 2, item: "Delete", left: ["a b", "d e", "f g", "i j"] },
    { kind: "column", index: 2, item: "Clear contents", left: ["a b _", "d e _", "f g _", "i j _"] },
    { kind: "column", index: 1, item: "Duplicate", left: ["a b b c", "d e e _", "f g g h", "i j j _"] },
    { kind: "column", index: 0, item: "Insert right", left: ["a _ b c", "d _ e _", "f _ g h", "i _ j _"] },
  ] as const)("does to $kind $index alone what the menu says: $item", async ({ kind, index, item, left }) => {
    await show(TWO_GAPS, 4);
    await choose(kind, index, item);
    expect(tableRows(editor)).toEqual(left);
    editor.commands.undo();
    expect(tableRows(editor)).toEqual(["a b c", "d e _", "f g h", "i j _"]);
  });

  it("deletes the column that the handle is over when the first row lacks a cell", async () => {
    await show(table(row(td("a"), td("b")), row(td("c"), td("d"), td("e"))), 4);
    const [first] = handles("column");
    await choose("column", 0, "Delete");
    expect(tableRows(editor)).toEqual(["b _", "d e"]);
    // The last column has a handle since. The one that was clicked is not another one for that, or its menu would not open.
    expect(handles("column")).toHaveLength(2);
    expect(first!.isConnected).toBe(false);
  });

  it("changes no row or column where too many cells are missing", async () => {
    await show(table(row(td("a"), td("b")), ...Array.from({ length: 301 }, () => row(td("x")))), 4);
    const { doc } = editor.state;
    for (const item of ["Delete", "Duplicate", "Insert above"]) {
      // oxlint-disable-next-line no-await-in-loop
      await choose("row", 0, item);
      // oxlint-disable-next-line no-await-in-loop
      await choose("column", 0, item === "Insert above" ? "Insert left" : item);
    }
    expect(editor.state.doc.eq(doc)).toBe(true);
    await choose("row", 0, "Clear contents");
    expect(tableRows(editor).slice(0, 2)).toEqual(["_ _", "x"]);
  });
});
