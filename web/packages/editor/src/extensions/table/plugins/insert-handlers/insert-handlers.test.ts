/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { Node } from "@tiptap/pm/model";
import type { Editor } from "@tiptap/core";
import { afterEach, expect, it, vi } from "vitest";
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
