/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, expect, it, vi } from "vitest";
import { createEditor, destroyEditors, selectBars, typeText } from "../../../editor-test-fixture";

afterEach(() => {
  vi.restoreAllMocks();
  destroyEditors();
  document.body.replaceChildren();
});

const table = (a: string, b: string, c: string, d: string) =>
  `<table><tbody><tr><td><p>${a}</p></td><td><p>${b}</p></td></tr><tr><td><p>${c}</p></td><td><p>${d}</p></td></tr></tbody></table>`;
const TABLE = table("a", "b", "c", "d");

// A browser has places for its caret right before and right behind a table. In ours they are in the frame, outside all cells.
it.each([
  { from: "the start of the text below", content: `<p>above</p>${TABLE}<p>|below</p>`, to: "behind", typed: "dx" },
  { from: "the end of the text above", content: `<p>above|</p>${TABLE}<p>below</p>`, to: "before", typed: "xa" },
  {
    from: "the start of the first cell",
    content: `<p>above</p>${table("|a", "b", "c", "d")}`,
    to: "before",
    typed: "abovex",
  },
  {
    from: "the end of the last cell",
    content: `${table("a", "b", "c", "d|")}<p>below</p>`,
    to: "behind",
    typed: "xbelow",
  },
  { from: "a table that is all there is", content: table("a", "b|", "c", "d"), to: "before", typed: "xa" },
  { from: "a table that is all there is", content: table("a", "b|", "c", "d"), to: "behind", typed: "dx" },
])("the caret goes on from $from, when the browser puts it $to the table", async ({ content, to, typed }) => {
  const editor = await createEditor({ content });
  editor.view.focus();
  selectBars(editor);
  // ProseMirror takes a caret at the start of the document for a slip of the browser if the focus has only just come
  const now = Date.now() + 1000;
  vi.spyOn(Date, "now").mockReturnValue(now);

  const element = editor.view.dom.querySelector("table")!;
  const frame = element.parentNode!;
  const at = [...frame.childNodes].indexOf(element);
  document.getSelection()!.collapse(frame, to === "before" ? at : at + 1);
  document.dispatchEvent(new Event("selectionchange"));

  typeText(editor, "x");
  expect(editor.state.selection.$head.parent.textContent).toBe(typed);
  expect(document.getSelection()!.focusNode!.textContent).toBe(typed);
});
