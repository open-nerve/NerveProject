// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Editor } from "@tiptap/core";
import { CellSelection } from "@tiptap/pm/tables";
import { afterEach, describe, expect, it } from "vitest";
import { bare, createEditor, destroyEditors, tableRows } from "../editor-test-fixture";

// The browser has its caret where the user has clicked, or where an arrow key has led, before it says so. A page that was
// busy hands over what the user does next right behind, and that is for where the caret is.

afterEach(destroyEditors);

const TABLE = "<table><tbody><tr><td><p>one</p></td><td><p>two</p></td></tr></tbody></table>";

const placeOf = ({ state: { doc } }: Editor, text: string) => {
  let at = -1;
  doc.descendants((node, pos) => void (node.isText && node.text === text && (at = pos)));
  return at;
};

/** An editor with the focus, that knows of the selection from one place to the other, or of the two cells. */
const focused = async (content: string, from: string, to?: string) => {
  const editor = await createEditor({ content });
  const [start, end] = [placeOf(editor, from), placeOf(editor, to ?? from)];
  editor.view.focus();
  if (to) {
    const cell = (pos: number) => editor.state.doc.resolve(editor.state.doc.resolve(pos).before(-1));
    editor.view.dispatch(editor.state.tr.setSelection(new CellSelection(cell(start), cell(end))));
  } else editor.commands.setTextSelection({ from: start, to: start + 1 });
  return editor;
};

/** The browser's own caret, behind the first letter of a text. It has not said yet that it is there. */
const browserGoesTo = (editor: Editor, text: string) => {
  const { node } = editor.view.domAtPos(placeOf(editor, text) + 1);
  document.getSelection()!.collapse(node, 1);
};

const press = ({ view }: Editor, key: string, init: KeyboardEventInit = {}) =>
  view.dom.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init }));

describe("a key right behind a click", () => {
  it("leaves the table that the caret was in alone, and the text by a Tab", async () => {
    const editor = await focused(`${TABLE}<p>end</p>`, "two");
    browserGoesTo(editor, "end");
    expect(press(editor, "Tab"), "it is the browser's").toBe(true);
    expect(editor.view.dom.querySelectorAll("tr")).toHaveLength(1);
    expect(editor.state.selection.$from.parent.textContent).toBe("end");
  });

  it("takes nothing away that was selected before", async () => {
    const editor = await focused("<p>first</p><p>end</p>", "first");
    browserGoesTo(editor, "end");
    press(editor, "Backspace", { keyCode: 8 });
    // the browser deletes the letter before its caret
    expect(bare(editor.getHTML())).toBe("<p>first</p><p>end</p>");
    expect(editor.state.selection.empty).toBe(true);
  });

  it("empties no cells that were selected before", async () => {
    const editor = await focused(`${TABLE}<p>end</p>`, "one", "two");
    browserGoesTo(editor, "end");
    press(editor, "Backspace", { keyCode: 8 });
    expect(tableRows(editor)).toEqual(["one two"]);
  });

  it("breaks the line that the caret is in", async () => {
    const editor = await focused("<p>first</p><p>end</p>", "first");
    browserGoesTo(editor, "end");
    press(editor, "Enter");
    expect(bare(editor.getHTML())).toBe("<p>first</p><p>e</p><p>nd</p>");
  });

  it("is left to an input method while that composes", async () => {
    const editor = await focused("<p>first</p><p>end</p>", "first");
    const before = editor.state.selection;
    browserGoesTo(editor, "end");
    press(editor, "Enter", { isComposing: true, keyCode: 229 });
    expect(editor.state.selection.eq(before)).toBe(true);
  });
});

it("a button of the toolbar right behind a click does nothing to what was selected before", async () => {
  const editor = await focused("<p>first</p><p>end</p>", "first");
  browserGoesTo(editor, "end");
  editor.view.dom.lastElementChild!.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
  editor.commands.toggleBold();
  expect(bare(editor.getHTML())).toBe("<p>first</p><p>end</p>");
});
