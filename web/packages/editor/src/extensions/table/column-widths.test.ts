/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, expect, it } from "vitest";
import { createEditor, destroyEditors, selectBars, typeText } from "../../editor-test-fixture";

afterEach(() => {
  destroyEditors();
  document.body.replaceChildren();
});

/** What the cells say about the widths of their columns. */
const saved = (html: string) => [...html.matchAll(/ colwidth="([^"]*)"/g)].map(([, widths]) => widths);

it.each([
  { tag: "td", stored: "200,120", kept: "200,120" },
  { tag: "th", stored: "200,120", kept: "200,120" },
  // 0 is a column without a width of its own
  { tag: "td", stored: "200,0", kept: "200,0" },
  { tag: "td", stored: "200,wide", kept: "200,0" },
])("keeps the width of each column that a <$tag> spans: $stored", async ({ tag, stored, kept }) => {
  const cell = (text: string) => `<${tag} colspan="2" colwidth="${stored}"><p>${text}</p></${tag}>`;
  const editor = await createEditor({
    content: `<table><tbody><tr>${cell("a|")}</tr><tr>${cell("b")}</tr></tbody></table>`,
  });
  selectBars(editor);
  typeText(editor, "x");
  expect(saved(editor.getHTML())).toEqual([kept, kept]);
  const widths = kept.split(",").map((width) => (width === "0" ? "" : `${width}px`));
  expect([...editor.view.dom.querySelectorAll("col")].map((column) => column.style.width)).toEqual(widths);
});
