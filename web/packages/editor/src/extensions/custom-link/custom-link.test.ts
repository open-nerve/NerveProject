/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Editor } from "@tiptap/core";
import { afterEach, expect, it } from "vitest";
import { createEditor, destroyEditors } from "../../editor-test-fixture";

afterEach(() => {
  destroyEditors();
  document.body.replaceChildren();
});

const typeText = (editor: Editor, text: string) => {
  for (const character of text) {
    const { from, to } = editor.state.selection;
    editor.view.dispatch(editor.state.tr.insertText(character, from, to));
  }
};
const paste = (editor: Editor, type: "text/plain" | "text/html", content: string) => {
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", {
    value: { getData: (asked: string) => (asked === type ? content : "") },
  });
  editor.view.dom.dispatchEvent(event);
};
const links = (editor: Editor) =>
  Array.from(editor.view.dom.querySelectorAll("a"), (link) => [link.textContent, link.getAttribute("href")]);

// The server drops a link with a protocol of its own choosing and keeps the text. No way of writing one may show a link
// that is gone after the save.
const REFUSED = "ftp://files.example.com/x";
const KEPT = "https://example.com/x";

it("links a typed address only when the server keeps it", async () => {
  const editor = await createEditor();
  typeText(editor, `${REFUSED} ${KEPT} end`);
  expect(editor.getText()).toBe(`${REFUSED} ${KEPT} end`);
  expect(links(editor)).toEqual([[KEPT, KEPT]]);
});

it("links an address in pasted text only when the server keeps it", async () => {
  const editor = await createEditor();
  paste(editor, "text/plain", `${REFUSED} and ${KEPT} and [files](${REFUSED})`);
  expect(editor.getText()).toBe(`${REFUSED} and ${KEPT} and files`);
  expect(links(editor)).toEqual([[KEPT, KEPT]]);
});

it("keeps the text of a pasted anchor whose address the server refuses", async () => {
  const editor = await createEditor();
  paste(editor, "text/html", `<p><a href="${REFUSED}">files</a> <a href="${KEPT}">site</a> <a href="/x">here</a></p>`);
  expect(editor.getText()).toBe("files site here");
  expect(links(editor)).toEqual([
    ["site", KEPT],
    ["here", "/x"],
  ]);
});

it.each([
  { address: KEPT, text: "read this", expected: [["this", KEPT]] },
  { address: REFUSED, text: `read ${REFUSED}`, expected: [] },
])("pastes $address over a selection", async ({ address, text, expected }) => {
  const editor = await createEditor({ content: "<p>read this</p>" });
  editor.commands.setTextSelection({ from: 6, to: 10 });
  paste(editor, "text/plain", address);
  expect(editor.getText()).toBe(text);
  expect(links(editor)).toEqual(expected);
});
