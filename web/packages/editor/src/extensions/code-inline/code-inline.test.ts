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
  { typed: "**先跑**`make`再说", opened: "<p><strong>先跑</strong><code>make</code>再说</p>" },
])("marks code typed as $typed, and what is typed after it is no code", async ({ typed, opened }) => {
  const editor = await createEditor();
  typeText(editor, typed);
  expect(bare(editor.getHTML())).toBe(opened);
});

it.each([
  { typed: "`*args` and `**kwargs`", opened: "<p><code>*args</code> and <code>**kwargs</code> end</p>" },
  { typed: "`**kwargs` or **args**", opened: "<p><code>**kwargs</code> or <strong>args</strong> end</p>" },
  { typed: "`_x` and `_y`", opened: "<p><code>_x</code> and <code>_y</code> end</p>" },
  { typed: "`~~a` or ~~b~~", opened: "<p><code>~~a</code> or <s>b</s> end</p>" },
  { typed: "`rm *` then *now*", opened: "<p><code>rm *</code> then <em>now</em> end</p>" },
])("leaves a character in code alone that looks like the start of another mark: $typed", async ({ typed, opened }) => {
  const editor = await createEditor();
  typeText(editor, `${typed} end`);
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

it("makes code of what an input method puts between backticks, the closing one with it", async () => {
  const editor = await createEditor();
  typeText(editor, "run `");
  editor.view.dispatch(editor.state.tr.insertText("make`"));
  editor.view.dom.dispatchEvent(new CompositionEvent("compositionend"));
  await new Promise((resolve) => setTimeout(resolve, 0));
  typeText(editor, " first");
  expect(bare(editor.getHTML())).toBe("<p>run <code>make</code> first</p>");
});

// its text, as TipTap reads it, is the name: @Ada, and @O`Neil
const mention = (id: string) =>
  `<mention-component id="${id}" entity_identifier="gone" entity_name="user_mention"></mention-component>`;
it.each([
  {
    content: `<p>one two three \`ask ${mention("Ada")}</p>`,
    typed: " first` end",
    opened: `<p>one two three <code>ask ${mention("Ada")} first</code> end</p>`,
  },
  {
    content: `<p>one</p><p>${mention("O`Neil")}</p>`,
    typed: " first` end",
    opened: `<p>one</p><p>${mention("O`Neil")} first\` end</p>`,
  },
])("makes code of what is typed between backticks beside a mention: $opened", async ({ content, typed, opened }) => {
  const editor = await createEditor({ content });
  editor.commands.setTextSelection(editor.state.doc.content.size - 1);
  typeText(editor, typed);
  expect(bare(editor.getHTML())).toBe(opened);
});

it("gives code only the marks that both of its backticks are typed in", async () => {
  const editor = await createEditor();
  editor.commands.toggleBold();
  typeText(editor, "run `a");
  editor.commands.toggleBold();
  typeText(editor, " b` c");
  expect(bare(editor.getHTML())).toBe("<p><strong>run </strong><code>a b</code> c</p>");
});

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

// The right arrow and Delete are the browser's to carry out, from where its own caret is.
it.each([
  "<p>run <code>make</code> first</p>",
  "<p>run <strong><code>make</code></strong> first</p>",
  "<p><s><code>make</code> first</s></p>",
  '<p>run <a href="https://x.test/a"><strong><code>make</code></strong></a></p>',
])("has the browser go on past the caret drawn at the start of code: %s", async (content) => {
  const editor = await createEditor({ content });
  const { view } = editor;
  view.focus();
  for (const [key, keyCode] of [["ArrowRight", 39] as const, ["Delete", 46] as const]) {
    editor
      .chain()
      .setTextSelection(1 + editor.getText().indexOf("make"))
      .setMark("code")
      .run();
    expect(view.dom.querySelector("code .fake-cursor")).not.toBeNull();
    view.dom.dispatchEvent(new KeyboardEvent("keydown", { key, keyCode, bubbles: true, cancelable: true }));
    const { focusNode, focusOffset } = document.getSelection()!;
    expect([key, focusNode?.nodeName, focusNode?.nodeValue, focusOffset]).toEqual([key, "#text", "make", 0]);
  }
});

it.each([
  "<p>run <code>make</code> first</p>",
  "<p>run <strong><code>make</code></strong> first</p>",
  '<p>run <a href="https://x.test/a"><code>make</code></a> first</p>',
])("gives an input method a text of its own to compose in right before code: %s", async (content) => {
  const editor = await createEditor({ content });
  const { view } = editor;
  view.focus();
  editor.commands.setTextSelection(5);
  view.dom.dispatchEvent(new CompositionEvent("compositionstart"));
  const { startContainer, startOffset } = document.getSelection()!.getRangeAt(0);
  // what ProseMirror sets the caret off with
  expect((startContainer.childNodes[startOffset - 1] as Element).className).toBe("ProseMirror-separator");
});
