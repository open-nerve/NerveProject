/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Editor } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import { bare, createEditor, destroyEditors, selectBars, typeKey, typeText } from "../../editor-test-fixture";

afterEach(() => {
  destroyEditors();
  document.body.replaceChildren();
});

const mention = (id: string) =>
  `<mention-component id="${id}" entity_identifier="gone" entity_name="user_mention"></mention-component>`;
const MENTION = mention("ada");
const EMOJI = '<span data-name="smile" data-type="emoji">😄</span>';
const LONG = "word ".repeat(40).trim();

const open = async (content: string) => {
  const editor = await createEditor({ content });
  selectBars(editor);
  return editor;
};

// The x typed after it shows where the caret is.
const rows = [
  // the closing one
  { content: "<p>run `make|</p>", typed: "<p>run <code>make</code>x</p>" },
  { content: "<p>run `make| now</p>", typed: "<p>run <code>make</code>x now</p>" },
  { content: "<p>`a<br>b|</p>", typed: "<p><code>a<br>b</code>x</p>" },
  { content: `<p>\`${LONG}|</p>`, typed: `<p><code>${LONG}</code>x</p>` },
  { content: "<p>`a|<code>b</code></p>", typed: "<p><code>a</code>x<code>b</code></p>" },
  // the opening one
  { content: "<p>run |make` now</p>", typed: "<p>run <code>xmake</code> now</p>" },
  { content: "<p>|make`</p>", typed: "<p><code>xmake</code></p>" },
  { content: "<p>|a<br>b`</p>", typed: "<p><code>xa<br>b</code></p>" },
  { content: `<p>|${LONG}\`</p>`, typed: `<p><code>x${LONG}</code></p>` },
  { content: "<p><strong>run |make`</strong></p>", typed: "<p><strong>run <code>xmake</code></strong></p>" },
  { content: "<p>run |a <strong>b</strong> c`</p>", typed: "<p>run <code>xa b c</code></p>" },
  // both would do
  { content: "<p>`a|b`</p>", typed: "<p><code>a</code>xb`</p>" },
  // around a selection
  { content: "<p>run |make| now</p>", typed: "<p>run <code>make</code>x now</p>" },
  { content: "<p>|ab| cd ` ef</p>", typed: "<p><code>ab</code>x cd ` ef</p>" },
  { content: "<p>ab |cd| ef`</p>", typed: "<p>ab <code>cd</code>x ef`</p>" },
  { content: "<p>`ab |cd| ef</p>", typed: "<p>`ab <code>cd</code>x ef</p>" },
  { content: "<p>|a <strong>b</strong>| c</p>", typed: "<p><code>a </code><strong><code>b</code>x</strong> c</p>" },
  { content: `<p>|${LONG}|</p>`, typed: `<p><code>${LONG}</code>x</p>` },
  { content: `<p>|ask ${MENTION}| now</p>`, typed: `<p><code>ask ${MENTION}</code>x now</p>` },
];
// with something between them that is no text
const literal = [
  { content: `<p>\`ask ${MENTION} now|</p>`, typed: `<p>\`ask ${MENTION} now\`x</p>` },
  { content: `<p>|ask ${MENTION} now\`</p>`, typed: `<p>\`xask ${MENTION} now\`</p>` },
  { content: `<p>\`${EMOJI}|</p>`, typed: `<p>\`${EMOJI}\`x</p>` },
  { content: `<p>|${EMOJI}\`</p>`, typed: `<p>\`x${EMOJI}\`</p>` },
  { content: `<p>${mention("O`Neil")} now|</p>`, typed: `<p>${mention("O`Neil")} now\`x</p>` },
  { content: "<p>`a <code>b</code> c|</p>", typed: "<p>`a <code>b</code> c`x</p>" },
  { content: "<p>|a <code>b</code> c`</p>", typed: "<p>`xa <code>b</code> c`</p>" },
  { content: "<p>|a`<code>b</code></p>", typed: "<p>`xa`<code>b</code></p>" },
  { content: "<p>|a <code>b</code>| c</p>", typed: "<p>`x c</p>" },
  { content: "<p>`|</p>", typed: "<p>``x</p>" },
  { content: "<p>|`</p>", typed: "<p>`x`</p>" },
  { content: "<pre><code>a|b|c</code></pre>", typed: "<pre><code>a`xc</code></pre>" },
];

// Some keyboards send no key that has a name, only the text.
describe.each([
  { by: "key", type: (editor: Editor) => typeKey(editor, "`") },
  { by: "text", type: (editor: Editor) => typeText(editor, "`") },
])("a backtick typed as a $by", ({ type }) => {
  it.each(rows)("makes code of $content", async ({ content, typed }) => {
    const editor = await open(content);
    type(editor);
    typeText(editor, "x");
    expect(bare(editor.getHTML())).toBe(typed);
  });

  it.each(literal)("is a character in $content", async ({ content, typed }) => {
    const editor = await open(content);
    type(editor);
    typeText(editor, "x");
    expect(bare(editor.getHTML())).toBe(typed);
  });
});

it.each(rows)("takes one undo to be back at $content", async ({ content }) => {
  const editor = await open(content);
  const before = editor.getHTML();
  const { from, to } = editor.state.selection;
  typeKey(editor, "`");
  expect(editor.getHTML()).not.toBe(before);
  editor.commands.undo();
  expect(editor.getHTML()).toBe(before);
  expect(editor.state.selection).toMatchObject({ from, to });
});

it.each(["<p>run `make| now</p>", "<p>run |make` now</p>"])(
  "is a character again with Backspace: %s",
  async (content) => {
    const editor = await open(content);
    typeKey(editor, "`");
    editor.view.dom.dispatchEvent(new KeyboardEvent("keydown", { key: "Backspace", bubbles: true, cancelable: true }));
    expect(bare(editor.getHTML())).toBe(content.replace("|", "`"));
  }
);

it.each(["<p>run |make`</p>", "<p>run `make|</p>"])(
  "is a character of code that is being typed: %s",
  async (content) => {
    const editor = await open(content);
    editor.commands.setCode();
    typeText(editor, "`x");
    expect(bare(editor.getHTML())).toBe(content.replace("|", "<code>`x</code>"));
  }
);

it("is a character while an input method composes", async () => {
  const editor = await open("<p>run `make|</p>");
  editor.view.dom.dispatchEvent(new CompositionEvent("compositionstart"));
  typeText(editor, "`");
  expect(bare(editor.getHTML())).toBe("<p>run `make`</p>");
});
