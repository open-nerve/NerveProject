/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, expect, it } from "vitest";
import { bare, createEditor, destroyEditors } from "../editor-test-fixture";
import { openEmojiPicker, setLinkEditor, toggleCodeBlock } from "./editor-commands";

afterEach(() => {
  destroyEditors();
  document.body.replaceChildren();
});

const LITERAL = "a & b <b>x</b> *c* `d`";

it("inserts a link's text as it was given, not as markup", async () => {
  const editor = await createEditor({ content: "<p>see here now</p>" });
  editor.commands.setTextSelection({ from: 5, to: 9 });
  setLinkEditor(editor, "https://example.com", LITERAL);
  expect(editor.getText()).toBe(`see ${LITERAL} now`);
  const linked = editor.state.doc.firstChild!.child(1);
  expect(linked.text).toBe(LITERAL);
  expect(linked.marks.map((mark) => [mark.type.name, mark.attrs.href])).toEqual([["link", "https://example.com"]]);
});

it("turns selected lines into one code block, whatever Markdown they contain", async () => {
  const lines = ["# a *b*", "", "```", "  <T> & c", "```"];
  const editor = await createEditor();
  editor.commands.setContent({
    type: "doc",
    content: lines.map((line) => ({ type: "paragraph", content: line ? [{ type: "text", text: line }] : [] })),
  });
  editor.commands.setTextSelection({ from: 1, to: editor.state.doc.content.size - 1 });
  toggleCodeBlock(editor);
  expect(editor.getJSON().content).toMatchObject([
    { type: "codeBlock", attrs: { language: null }, content: [{ type: "text", text: lines.join("\n") }] },
  ]);
  expect(editor.isActive("codeBlock")).toBe(true);
});

it.each([
  { content: "<p>a <strong>bold</strong> b</p>", inCode: "<p>a <strong><code>bold</code></strong> b</p>" },
  {
    content: '<p>a <a href="https://x.test/a">link</a> b</p>',
    inCode: '<p>a <a href="https://x.test/a"><code>link</code></a> b</p>',
  },
])("turns selected text into inline code and back within the marks it has: $content", async ({ content, inCode }) => {
  const editor = await createEditor({ content });
  editor.commands.setTextSelection({ from: 3, to: 7 });
  toggleCodeBlock(editor);
  expect(bare(editor.getHTML())).toBe(inCode);
  toggleCodeBlock(editor);
  expect(bare(editor.getHTML())).toBe(content);
  editor.view.dom.dispatchEvent(new KeyboardEvent("keydown", { key: "`", bubbles: true, cancelable: true }));
  expect(bare(editor.getHTML()), "by its key").toBe(inCode);
});

it("keeps the text around a selection that becomes a code block", async () => {
  const editor = await createEditor({ content: "<p>one two</p><p>three four</p>" });
  editor.commands.setTextSelection({ from: 5, to: 15 });
  toggleCodeBlock(editor);
  expect(editor.state.doc.content.content.map((node) => [node.type.name, node.textContent])).toEqual([
    ["paragraph", "one "],
    ["codeBlock", "two\nthree"],
    ["paragraph", " four"],
  ]);
});

it("opens the emoji picker by typing its trigger", async () => {
  const editor = await createEditor({ content: "<p>hi </p>" });
  editor.commands.setTextSelection(4);
  openEmojiPicker(editor);
  expect(editor.getText()).toBe("hi :");
});
