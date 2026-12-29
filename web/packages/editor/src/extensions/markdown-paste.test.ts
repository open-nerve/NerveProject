/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, expect, it } from "vitest";
import { bare, createEditor, destroyEditors, pasteText } from "../editor-test-fixture";

afterEach(() => {
  destroyEditors();
  document.body.replaceChildren();
});

const editorWith = async (text: string, into: string, at: number) => {
  const editor = await createEditor({ content: into });
  editor.commands.setTextSelection(at);
  pasteText(editor, text);
  return editor;
};

const paste = async (text: string, into: string, at: number) =>
  bare((await editorWith(text, into, at)).getHTML()).replace(/ (?:style|colspan|rowspan|colwidth)="[^"]*"/g, "");

const cell = (content: string) => `<table><tbody><tr><td>${content}</td></tr></tbody></table>`;

const FOO = { empty: "<p>foo</p>", end: "<p>abfoo</p>", middle: "<p>afoob</p>" };

// A terminal or an editor copies the end of a line along with it.
it.each([
  { text: "foo\n", ...FOO, code: "abfoo\n" },
  { text: "foo\r\n", ...FOO, code: "abfoo\n" },
  { text: "\nfoo", ...FOO, code: "ab\nfoo" },
  { text: "foo\n\n", ...FOO, code: "abfoo\n\n" },
  { text: "\n \nfoo\n \n", ...FOO, code: "ab\n \nfoo\n \n" },
  { text: "a\nb\n", empty: "<p>a<br>b</p>", end: "<p>aba<br>b</p>", middle: "<p>aa<br>bb</p>", code: "aba\nb\n" },
  {
    text: "a\n\nb\n",
    empty: "<p>a</p><p>b</p>",
    end: "<p>aba</p><p>b</p>",
    middle: "<p>aa</p><p>bb</p>",
    code: "aba\n\nb\n",
  },
  {
    text: "- a\n- b\n",
    empty: "<ul><li><p>a</p></li><li><p>b</p></li></ul>",
    end: "<p>aba</p><ul><li><p>b</p></li></ul>",
    middle: "<p>aa</p><ul><li><p>bb</p></li></ul>",
    code: "ab- a\n- b\n",
  },
  // the spaces of the lines themselves stay
  { text: "\n foo \n", empty: "<p> foo </p>", end: "<p>ab foo </p>", middle: "<p>a foo b</p>", code: "ab\n foo \n" },
])("pastes $text without the line breaks around it, and into a code block as it is", async (expected) => {
  const { text, empty, end, middle, code } = expected;
  expect(await paste(text, "<p></p>", 1)).toBe(empty);
  expect(await paste(text, "<p>ab</p>", 3)).toBe(end);
  expect(await paste(text, "<p>ab</p>", 2)).toBe(middle);
  expect(await paste(text, cell("<p>ab</p>"), 6)).toBe(cell(end));
  expect(await paste(text, "<pre><code>ab</code></pre>", 3)).toBe(`<pre><code>${code}</code></pre>`);
});

it.each([
  { text: "foo\n", code: "<code>afoob</code>" },
  { text: "\nfoo", code: "<code>afoob</code>" },
  { text: "a\nb\n", code: "<code>aa</code><br><code>bb</code>" },
  { text: "  ", code: "<code>a  b</code>" },
])("pastes $text into inline code without the line breaks around it", async ({ text, code }) => {
  expect(await paste(text, "<p>run <code>ab</code></p>", 6)).toBe(`<p>run ${code}</p>`);
});

// markdown-it writes a line break of its own between the text of a list item and a block in it.
it.each([
  { text: "- a\n  - b\n- c", item: 'listItem(paragraph("a"), bulletList(listItem(paragraph("b"))))', more: true },
  { text: "- a\n  1. b", item: 'listItem(paragraph("a"), orderedList(listItem(paragraph("b"))))' },
  { text: "- a\n  > b", item: 'listItem(paragraph("a"), blockquote(paragraph("b")))' },
  { text: "- a\n  # b", item: 'listItem(paragraph("a"), heading("b"))' },
  { text: "- *a*\n  - b", item: 'listItem(paragraph(italic("a")), bulletList(listItem(paragraph("b"))))' },
  // the line that its author has broken
  {
    text: "- a\n  b\n  - c",
    item: 'listItem(paragraph("a", hardBreak, "b"), bulletList(listItem(paragraph("c"))))',
  },
])("adds nothing to the text of a list item before a block in it: $text", async ({ text, item, more }) => {
  const { doc } = (await editorWith(text, "<p></p>", 1)).state;
  expect(doc.toString()).toBe(`doc(bulletList(${item}${more ? ', listItem(paragraph("c"))' : ""}))`);
});

it("adds nothing to the text of a task, neither before nor behind it", async () => {
  const { doc } = (await editorWith("- [ ] a\n  - [x] b", "<p></p>", 1)).state;
  expect(doc.toString()).toBe('doc(taskList(taskItem(paragraph("a"), taskList(taskItem(paragraph("b"))))))');
});

it.each([
  { text: "a<br>b", pasted: "<p>a<br>b</p>" },
  { text: "a<BR />b<br/>c", pasted: "<p>a<br>b<br>c</p>" },
  { text: '**a<br class="x">b**</br>c', pasted: "<p><strong>a<br>b</strong><br>c</p>" },
  { text: "[a<br>b](https://x.test/a)", pasted: '<p><a href="https://x.test/a">a<br>b</a></p>' },
  { text: "- a<br>b", pasted: "<ul><li><p>a<br>b</p></li></ul>" },
  { text: "# a<br>b", pasted: "<h1>a<br>b</h1>" },
  {
    text: "|h<br>i|\n|-|\n|a<br>b|",
    pasted:
      '<table><tbody><tr><th background="none"><p>h<br>i</p></th></tr><tr><td><p>a<br>b</p></td></tr></tbody></table>',
  },
  // the end of the line is no second break
  { text: "a<br>\nb<br> \nc", pasted: "<p>a<br>b<br>c</p>" },
  // as it is written, in code or escaped, and what only begins like it
  { text: "`a<br>b`", pasted: "<p><code>a&lt;br&gt;b</code></p>" },
  { text: "```\na<br>b\n```", pasted: "<pre><code>a&lt;br&gt;b</code></pre>" },
  { text: "a\\<br>b", pasted: "<p>a&lt;br&gt;b</p>" },
  { text: "a<brand>b<br", pasted: "<p>a&lt;brand&gt;b&lt;br</p>" },
])("pastes a line break written as a tag as one, and in code as it is: $text", async ({ text, pasted }) => {
  expect(await paste(text, "<p></p>", 1)).toBe(pasted);
});

it.each([
  { text: " *x* y", pasted: " <em>x</em> y" },
  { text: "  **x**", pasted: "  <strong>x</strong>" },
  { text: " `x` y", pasted: " <code>x</code> y" },
  { text: "\n *x* y\n", pasted: " <em>x</em> y" },
])("keeps the space that $text starts with", async ({ text, pasted }) => {
  expect(await paste(text, "<p>ab</p>", 3)).toBe(`<p>ab${pasted}</p>`);
  expect(await paste(text, "<p></p>", 1)).toBe(`<p>${pasted}</p>`);
});
