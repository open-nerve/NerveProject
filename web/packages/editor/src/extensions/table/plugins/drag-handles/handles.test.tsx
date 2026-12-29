/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Editor } from "@tiptap/core";
import { undoDepth } from "@tiptap/pm/history";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { TableMap } from "@tiptap/pm/tables";
import type { Rect } from "@tiptap/pm/tables";
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
  vi.restoreAllMocks();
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

const menu = () => document.querySelector<HTMLElement>('[role="dialog"]');

describe("the Escape of its menu", () => {
  const escape = (target: Element) =>
    act(async () =>
      target.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }))
    );
  /** Around the text, as a dialog, that has the focus once the command palette over the menu is closed. */
  const around = () => editor.view.dom.closest<HTMLElement>("body > div")!;

  it.each([
    { where: "in the menu", target: menu },
    { where: "in the text", target: () => editor.view.dom },
    { where: "in another control of the text", target: () => handles("column")[0]! },
    { where: "in what is around the text", target: around },
    { where: "with the focus on nothing", target: () => document.body },
  ])("is one that is pressed $where", async ({ target }) => {
    await show(table(row(td("a|"), td("b"))));
    await act(async () => handles("row")[0]!.click());
    // as does the dialog that the text is in, while that may not be closed
    menu()!.addEventListener("keydown", (event) => event.preventDefault());
    await escape(target()!);
    expect(menu()).toBeNull();
  });

  it("is none that is pressed in what lies over it, as the command palette", async () => {
    await show(table(row(td("a|"), td("b"))));
    await act(async () => handles("row")[0]!.click());
    await escape(document.body.appendChild(document.createElement("input")));
    expect(menu()).not.toBeNull();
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

const sum = (sizes: number[], from: number, to: number) => sizes.slice(from, to).reduce((all, size) => all + size, 0);

/** The line, and what is dragged of a column and of a row, that belong to this table and not to one in its cells. */
const markersOf = (element: Element) => [
  ...element.querySelectorAll<HTMLElement>(":scope > .table-drag-marker-container > *"),
];

describe("while a row or a column is dragged", () => {
  /** jsdom lays nothing out. The table is measured as if each row were as high, and each column as wide, as it says. */
  const layOut = (heights: number[], widths: number[]) => {
    const { node, pos, start } = findTable(editor.state.selection)!;
    const map = TableMap.get(node);
    const all = { top: 0, bottom: map.height, left: 0, right: map.width };
    const boxes = new Map<Node | null | undefined, Rect>();
    boxes.set((editor.view.nodeDOM(pos) as HTMLElement).querySelector("table"), all);
    node.forEach((_row, offset, top) =>
      boxes.set(editor.view.nodeDOM(start + offset), { ...all, top, bottom: top + 1 })
    );
    for (const cell of map.map) boxes.set(editor.view.nodeDOM(start + cell), map.findCell(cell));
    const measure = (name: "offsetTop" | "offsetHeight" | "offsetLeft" | "offsetWidth", of: (box: Rect) => number) =>
      vi.spyOn(HTMLElement.prototype, name, "get").mockImplementation(function (this: HTMLElement) {
        const box = boxes.get(this);
        return box ? of(box) : 0;
      });
    measure("offsetTop", ({ top }) => sum(heights, 0, top));
    measure("offsetHeight", ({ top, bottom }) => sum(heights, top, bottom));
    measure("offsetLeft", ({ left }) => sum(widths, 0, left));
    measure("offsetWidth", ({ left, right }) => sum(widths, left, right));
  };

  /** The mouse so far along the way that a kind is dragged; it strays off that way as it goes, which is to change nothing. */
  const mouse = async (kind: "row" | "column", type: string, at: number, target: EventTarget = window) => {
    const astray = -500 * Math.sign(at);
    const place = kind === "row" ? { clientX: astray, clientY: at } : { clientX: at, clientY: astray };
    await act(async () => void target.dispatchEvent(new MouseEvent(type, { ...place, bubbles: true })));
  };
  const marker = (kind: string) => editor.view.dom.querySelector<HTMLElement>(`.table-${kind}-marker`)!;

  /** Drags by so many pixels. The line is to be where it is said, and the rows afterwards are to be as they are said. */
  const drag = async (kind: "row" | "column", index: number, by: number, line: number, left: readonly string[]) => {
    await mouse(kind, "mousedown", 0, handles(kind)[index]!);
    await mouse(kind, "mousemove", by);
    expect(marker("drop").classList).not.toContain("hidden");
    const at = parseFloat(kind === "row" ? marker("drop").style.top : marker("drop").style.left);
    // drawn around it
    expect(Math.abs(at - line)).toBeLessThanOrEqual(2);
    await mouse(kind, "mouseup", by);
    expect(marker("drop").classList).toContain("hidden");
    expect(tableRows(editor)).toEqual(left);
  };

  it.each([
    { index: 0, by: 9, line: 0, left: ["a b", "c d", "e f"] },
    { index: 0, by: 10, line: 40, left: ["c d", "a b", "e f"] },
    { index: 2, by: -9, line: 40, left: ["a b", "c d", "e f"] },
    { index: 2, by: -10, line: 20, left: ["a b", "e f", "c d"] },
  ])("goes past a row from half of its height on: $index by $by", async ({ index, by, line, left }) => {
    await show(table(row(td("a|"), td("b")), row(td("c"), td("d")), row(td("e"), td("f"))));
    layOut([20, 20, 20], [50, 50]);
    await drag("row", index, by, line, left);
  });

  it.each([
    { by: 25, line: 60, left: ["d e f", "g h", "a b c", "i j k"] },
    { by: 15, line: 0, left: ["a b c", "d e f", "g h", "i j k"] },
  ])("has no line in a merged cell, but one at its nearest side, $line, and goes there", async ({ by, line, left }) => {
    await show(
      table(
        row(td("a|"), td("b"), td("c")),
        row(td("d"), td("e", " rowspan='2'"), td("f")),
        row(td("g"), td("h")),
        row(td("i"), td("j"), td("k"))
      )
    );
    layOut([20, 20, 20, 20], [50, 50, 50]);
    await drag("row", 0, by, line, left);
  });

  it.each(["row", "column"] as const)(
    "has the line over the table whose %s it is, not over one in a cell",
    async (kind) => {
      const inner = table(row(td("x"), td("y")), row(td("z"), td("w")));
      await show(table(row(td("a|"), `<td>${inner}</td>`), row(td("c"), td("d"))));
      layOut([60, 20], [50, 90]);
      const [outer, nested] = editor.view.dom.querySelectorAll("table");
      await mouse(kind, "mousedown", 0, handles(kind)[0]!);
      await mouse(kind, "mousemove", 100);
      const [drop, column, rowDrag] = markersOf(outer!);
      const [line, dragged] = kind === "row" ? [drop!.style.top, rowDrag!] : [drop!.style.left, column!];
      expect(line).toBe(kind === "row" ? "79px" : "138px");
      expect(dragged.classList).not.toContain("hidden");
      expect(markersOf(nested!).map(({ style }) => style.length)).toEqual([0, 0, 0]);
      await mouse(kind, "mouseup", 100);
      expect(markersOf(outer!).every(({ classList }) => classList.contains("hidden"))).toBe(true);
    }
  );

  it.each([
    { kind: "row", rows: ["c d"], size: { width: "100px", height: "" } },
    { kind: "column", rows: ["b", "d"], size: { width: "", height: "50px" } },
  ] as const)("carries a copy of the $kind, whose own cells are hidden meanwhile", async ({ kind, rows, size }) => {
    await show(table(row(td("a|"), td("b")), row(td("c"), td("d"))));
    layOut([20, 30], [40, 60]);
    const hidden = () => [...editor.view.dom.querySelectorAll(".content-hidden")].map((cell) => cell.textContent);
    await mouse(kind, "mousedown", 0, handles(kind)[1]!);
    await mouse(kind, "mousemove", 3);
    const copy = marker(kind === "row" ? "row-drag" : "col-drag").querySelector("table")!;
    expect(Array.from(copy.rows, (one) => Array.from(one.cells, (cell) => cell.textContent).join(" "))).toEqual(rows);
    expect(copy.style).toMatchObject({ ...size, opacity: "0.9" });
    expect(copy.querySelectorAll("button")).toHaveLength(0);
    expect(hidden()).toEqual(rows.join(" ").split(" "));
    await mouse(kind, "mouseup", 3);
    expect(hidden()).toEqual([]);
  });

  it.each(["row", "column"] as const)("leaves nothing to undo where a merged %s is put back", async (kind) => {
    const merged = td("a|", " colspan='2' rowspan='2'");
    await show(table(row(merged, td("b")), row(td("c")), row(td("d"), td("e"), td("f"))));
    layOut([20, 20, 20], [50, 50, 50]);
    await drag(kind, 0, 5, 0, ["a b", "c", "d e f"]);
    expect(undoDepth(editor.state)).toBe(0);
  });

  describe("in a table with a merged cell in the first row", () => {
    beforeEach(async () => {
      await show(table(row(td("a|"), td("b", " colspan='2'"), td("c")), row(td("1"), td("2"), td("3"), td("4"))));
      layOut([20, 20], [50, 50, 50, 50]);
    });

    it.each([
      { index: 0, by: 100, line: 150, left: ["b a c", "2 3 1 4"] },
      { index: 2, by: -20, line: 150, left: ["a b c", "1 2 3 4"] },
      { index: 1, by: 40, line: 200, left: ["a c b", "1 4 2 3"] },
      { index: 2, by: -90, line: 50, left: ["a c b", "1 4 2 3"] },
    ])("goes right behind that cell, or before it: $index by $by", async ({ index, by, line, left }) => {
      await drag("column", index, by, line, left);
    });

    it("shows what is dragged where it is, as wide as all of its columns", async () => {
      await mouse("column", "mousedown", 0, handles("column")[1]!);
      await mouse("column", "mousemove", 15);
      expect(marker("col-drag").style).toMatchObject({ left: "65px", width: "100px" });
      await mouse("column", "mouseup", 0);
    });
  });

  describe("in a table with rows of different heights and a merged cell in the first column", () => {
    beforeEach(async () => {
      await show(
        table(row(td("a|"), td("b")), row(td("c", " rowspan='2'"), td("d")), row(td("e")), row(td("f"), td("g")))
      );
      layOut([20, 60, 20, 20], [50, 50]);
    });

    it.each([
      { index: 1, by: 15, line: 120, left: ["a b", "f g", "c d", "e"] },
      { index: 1, by: -15, line: 0, left: ["c d", "e", "a b", "f g"] },
      { index: 2, by: -15, line: 100, left: ["a b", "c d", "e", "f g"] },
      { index: 2, by: -50, line: 20, left: ["a b", "f g", "c d", "e"] },
    ])("has the line where the rows are: at $line", async ({ index, by, line, left }) => {
      await drag("row", index, by, line, left);
    });

    it("shows what is dragged where it is, as high as all of its rows", async () => {
      await mouse("row", "mousedown", 0, handles("row")[1]!);
      await mouse("row", "mousemove", 15);
      expect(marker("row-drag").style).toMatchObject({ top: "35px", height: "80px" });
      await mouse("row", "mousemove", 300);
      expect(marker("row-drag").style.top).toBe("40px");
      await mouse("row", "mouseup", 0);
    });
  });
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
    { kind: "row", index: 1, item: "Insert above", left: ["a b c", "_ _ _", "d e _", "f g h", "i j _"] },
    { kind: "row", index: 1, item: "Insert below", left: ["a b c", "d e _", "_ _ _", "f g h", "i j _"] },
    { kind: "column", index: 2, item: "Delete", left: ["a b", "d e", "f g", "i j"] },
    { kind: "column", index: 2, item: "Clear contents", left: ["a b _", "d e _", "f g _", "i j _"] },
    { kind: "column", index: 1, item: "Duplicate", left: ["a b b c", "d e e _", "f g g h", "i j j _"] },
    { kind: "column", index: 1, item: "Insert left", left: ["a _ b c", "d _ e _", "f _ g h", "i _ j _"] },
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
    // Over 10,000 in few rows: each row has a handle to draw, and so has each cell of the first one.
    const short = Array.from({ length: 10 }, () => row(td("x")));
    await show(table(row(td("a"), td("b")), row(td("c"), td("d", " colspan='1001'")), ...short), 4);
    const { doc } = editor.state;
    for (const item of ["Delete", "Duplicate", "Insert above"]) {
      // oxlint-disable-next-line no-await-in-loop
      await choose("row", 1, item);
      expect(editor.state.doc.eq(doc), `${item}, of a row`).toBe(true);
      // oxlint-disable-next-line no-await-in-loop
      await choose("column", 0, item === "Insert above" ? "Insert left" : item);
      expect(editor.state.doc.eq(doc), `${item}, of a column`).toBe(true);
    }
    await choose("row", 1, "Clear contents");
    expect(tableRows(editor).slice(0, 3)).toEqual(["a b", "_ _", "x"]);
  });
});
