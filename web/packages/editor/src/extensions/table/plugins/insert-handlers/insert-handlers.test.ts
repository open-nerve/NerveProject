/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { Node } from "@tiptap/pm/model";
import type { Editor } from "@tiptap/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createEditor, destroyEditors, tableRows, typeText } from "../../../../editor-test-fixture";

afterEach(() => {
  vi.restoreAllMocks();
  destroyEditors();
  document.body.replaceChildren();
});

const table = (content: string) => `<table><tbody><tr><td>${content}</td></tr></tbody></table>`;

/** Each table by the text that it starts with, and how many buttons it has of its own for a new column or row. */
const buttons = (editor: Editor) =>
  Array.from(editor.view.dom.querySelectorAll("table"), (element) => [
    element.querySelector("p")!.textContent,
    Array.from(element.children).filter(({ tagName }) => tagName === "BUTTON").length,
  ]);

it("gives each table its buttons, also one that comes later or is in the cell of another", async () => {
  const editor = await createEditor({
    content: `${table("<p>a</p>")}<p>x</p>${table(`<p>b</p>${table("<p>c</p>")}`)}`,
  });
  expect(buttons(editor)).toEqual([
    ["a", 2],
    ["b", 2],
    ["c", 2],
  ]);
  editor.commands.insertContentAt(0, table("<p>new</p>"));
  editor.commands.deleteRange({ from: editor.state.doc.firstChild!.nodeSize, to: editor.state.doc.content.size });
  expect(buttons(editor)).toEqual([["new", 2]]);
});

it.each([
  { name: "Insert columns", left: ["a", "b c _", "d _ _"] },
  { name: "Insert rows", left: ["a", "b c", "d _", "_ _"] },
])("changes the table that a button is in, and not the one with the caret: $name", async ({ name, left }) => {
  const short = "<table><tbody><tr><td><p>b</p></td><td><p>c</p></td></tr><tr><td><p>d</p></td></tr></tbody></table>";
  const editor = await createEditor({ content: `${table("<p>a</p>")}<p>x</p>${short}` });
  editor.commands.setTextSelection(4);
  const [, button] = editor.view.dom.querySelectorAll(`button[aria-label="${name}"]`);
  button!.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
  document.dispatchEvent(new MouseEvent("mouseup"));
  expect(tableRows(editor)).toEqual(left);
  expect(editor.state.selection.from).toBe(4);
  editor.commands.undo();
  expect(tableRows(editor)).toEqual(["a", "b c", "d"]);
});

it("walks through the document as often for many tables as for one, when it opens and for a letter", async () => {
  const walked = vi.spyOn(Node.prototype, "descendants");
  const walks = async (tables: number) => {
    walked.mockClear();
    const editor = await createEditor({ content: table("<p>a</p>").repeat(tables) });
    const opened = walked.mock.contexts.filter((node) => node === editor.state.doc).length;
    expect(buttons(editor)).toHaveLength(tables);
    editor.commands.setTextSelection(4);
    typeText(editor, "b");
    return { opened, typed: walked.mock.contexts.filter((node) => node === editor.state.doc).length };
  };
  expect(await walks(20)).toEqual(await walks(1));
});

describe.each([
  { of: "columns", name: "Insert columns", far: 150, more: ["a b _", "c _ _"], fewer: ["a", "c"] },
  { of: "rows", name: "Insert rows", far: 40, more: ["a b", "c _", "_ _"], fewer: ["a b"] },
])("while the button of the $of is dragged", ({ of, name, far, more, fewer }) => {
  const CELLS = { "a b": "<td><p>a</p></td><td><p>b</p></td>", "c _": "<td><p>c</p></td><td><p></p></td>" };
  const show = async (...rows: string[]) => {
    const editor = await createEditor({
      content: `<table><tbody>${rows.map((cells) => `<tr>${cells}</tr>`).join("")}</tbody></table>`,
    });
    const button = editor.view.dom.querySelector<HTMLElement>(`button[aria-label="${name}"]`)!;
    const mouse = (type: string, at: number, target: EventTarget = document) =>
      target.dispatchEvent(
        new MouseEvent(type, of === "columns" ? { clientX: at, bubbles: true } : { clientY: at, bubbles: true })
      );
    mouse("mousedown", 0, button);
    return { editor, button, move: (to: number) => mouse("mousemove", to), drop: () => mouse("mouseup", 0) };
  };

  it("adds one each time that it has gone so far ahead, and none as it is let go", async () => {
    const { editor, button, move, drop } = await show(CELLS["a b"], CELLS["c _"]);
    const before = tableRows(editor);
    move(5);
    expect(button.classList).not.toContain("dragging");
    move(far - 1);
    expect(button.classList).toContain("dragging");
    expect(tableRows(editor)).toEqual(before);
    move(far);
    expect(tableRows(editor)).toEqual(more);
    move(2 * far - 1);
    drop();
    move(5 * far);
    expect([tableRows(editor), button.classList.contains("dragging")]).toEqual([more, false]);
  });

  it("takes the last one out as it goes back, while there is nothing in it and another is left", async () => {
    const empty = "<td><p></p></td>";
    const { editor, move, drop } = await (of === "columns"
      ? show(`<td><p>a</p></td>${empty}`, `<td><p>c</p></td>${empty}`)
      : show(CELLS["a b"], empty + empty));
    move(-far);
    expect(tableRows(editor)).toEqual(fewer);
    move(-3 * far);
    drop();
    expect(tableRows(editor)).toEqual(fewer);
  });

  it("leaves one with something in it", async () => {
    const { editor, move, drop } = await show(CELLS["a b"], CELLS["c _"]);
    move(-far);
    expect(tableRows(editor)).toEqual(["a b", "c _"]);
    // nor does the way back from there, to where it was pressed, count as one ahead
    move(0);
    expect(tableRows(editor)).toEqual(["a b", "c _"]);
    drop();
  });

  it("leaves one with nothing but images in it", async () => {
    const image =
      '<td><image-component src="11111111-1111-4111-8111-111111111111" id="one" width="100px"></image-component></td>';
    const { editor, move, drop } = await show(`<td><p>a</p></td>${image}`, image + image);
    move(-far);
    drop();
    expect(tableRows(editor)).toEqual(["a _", "_ _"]);
  });

  it("does nothing for another button of the mouse", async () => {
    const { editor, button, drop } = await show(CELLS["a b"], CELLS["c _"]);
    drop();
    const clicked = tableRows(editor);
    button.dispatchEvent(new MouseEvent("mousedown", { button: 2 }));
    drop();
    expect(tableRows(editor)).toEqual(clicked);
  });
});
