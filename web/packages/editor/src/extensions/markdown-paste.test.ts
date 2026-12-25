/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, expect, it } from "vitest";
import { bare, createEditor, destroyEditors, pasteText } from "../editor-test-fixture";

afterEach(() => {
  destroyEditors();
  document.body.replaceChildren();
});

const paste = async (text: string, into: string, at: number) => {
  const editor = await createEditor({ content: into });
  editor.commands.setTextSelection(at);
  pasteText(editor, text);
  return bare(editor.getHTML()).replace(/ (?:style|colspan|rowspan|colwidth)="[^"]*"/g, "");
};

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
