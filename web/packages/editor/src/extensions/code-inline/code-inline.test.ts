/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, expect, it } from "vitest";
import { bare, createEditor, destroyEditors, pasteText, typeText } from "../../editor-test-fixture";

afterEach(() => {
  destroyEditors();
  document.body.replaceChildren();
});

it.each([
  { typed: "run **`make`** first", opened: "<p>run <strong><code>make</code></strong> first</p>" },
  { typed: "~~`old_api()`~~ gone", opened: "<p><s><code>old_api()</code></s> gone</p>" },
  { typed: "**run `make`** first", opened: "<p><strong>run <code>make</code></strong> first</p>" },
  { typed: "**run `make` first** then", opened: "<p><strong>run <code>make</code> first</strong> then</p>" },
])("marks code typed as $typed, and what is typed after it is no code", async ({ typed, opened }) => {
  const editor = await createEditor();
  typeText(editor, typed);
  expect(bare(editor.getHTML())).toBe(opened);
});

const LONG = "x".repeat(120);

it.each([
  { typed: "`curl https://x.test/a -d 1`", code: "curl https://x.test/a -d 1" },
  { typed: `run \`curl https://x.test/a -d ${LONG}\``, code: `curl https://x.test/a -d ${LONG}` },
  { typed: "run `a **b** c`", code: "a b c" },
])(
  "makes one code of what is typed between backticks, also where it became a link or bold: $typed",
  async ({ typed, code }) => {
    const editor = await createEditor();
    typeText(editor, `${typed} next`);
    expect(bare(editor.getHTML())).toBe(`<p>${typed.startsWith("run") ? "run " : ""}<code>${code}</code> next</p>`);
  }
);

it.each([
  { content: "<p><strong>ab</strong></p>", typed: "<p><strong>a <code>x</code> b</strong></p>" },
  {
    content: '<p><a href="https://x.test/a">ab</a></p>',
    typed: '<p><a href="https://x.test/a">a <code>x</code> b</a></p>',
  },
])("types code within the mark it is typed in: $content", async ({ content, typed }) => {
  const editor = await createEditor({ content });
  editor.commands.setTextSelection(2);
  typeText(editor, " `x` ");
  expect(bare(editor.getHTML())).toBe(typed);
});

it.each([
  { content: "<p>a <code>bcde</code></p>", pasted: "<p>a <code>bcXXde</code></p>" },
  {
    content: "<p>a <strong><code>bcde</code></strong></p>",
    pasted: "<p>a <strong><code>bcXXde</code></strong></p>",
  },
  {
    content: '<p>a <a href="https://x.test/a"><code>bcde</code></a></p>',
    pasted: '<p>a <a href="https://x.test/a"><code>bcXXde</code></a></p>',
  },
])("makes text pasted into code part of it, with the marks it has: $content", async ({ content, pasted }) => {
  const editor = await createEditor({ content });
  editor.commands.setTextSelection(5);
  pasteText(editor, "XX");
  expect(bare(editor.getHTML())).toBe(pasted);
});
