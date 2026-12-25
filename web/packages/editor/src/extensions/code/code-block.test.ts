/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Editor } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import { getSlashCommandFilteredSections } from "@/extensions/slash-commands/command-items-list";
import { toggleCodeBlock } from "@/helpers/editor-commands";
import { ADA, bare, createEditor, destroyEditors, selectBars, typeText } from "../../editor-test-fixture";

afterEach(() => {
  destroyEditors();
  document.body.replaceChildren();
});

const MENTION = `<mention-component id="m" entity_identifier="${ADA.id}" entity_name="user_mention"></mention-component>`;
const EMOJI = '<span data-name="smile" data-type="emoji">😄</span>';
const LINE = `ask ${MENTION}${EMOJI} now<br>or later`;
const CODE = "ask @Ada😄 now\nor later";

const open = async (content: string) => {
  const editor = await createEditor({ content });
  editor.view.focus();
  selectBars(editor);
  return editor;
};

const press = (editor: Editor, key: string) =>
  editor.view.dom.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));

const chooseCode = (editor: Editor) => {
  const { from } = editor.state.selection;
  getSlashCommandFilteredSections({ disabledExtensions: [] })({ query: "code" })[0]!.items[0]!.command({
    editor,
    range: { from, to: from },
  });
};

/** A paste of what VS Code copies: the text, and what it says that the text is written in. */
const pasteFromVSCode = (editor: Editor, mode: string, text: string) => {
  const data: Record<string, string> = { "vscode-editor-data": JSON.stringify({ mode }), "text/plain": text };
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", { value: { files: [], getData: (type: string) => data[type] ?? "" } });
  editor.view.dom.dispatchEvent(event);
};

// Code holds nothing but text.
describe("mentions and emoji in what becomes code", () => {
  it.each<{ way: string; content: string; act: (editor: Editor) => void; left: string }>([
    { way: "the toolbar", content: `<p>a|${LINE}</p>`, act: toggleCodeBlock, left: `<pre><code>a${CODE}</code></pre>` },
    {
      way: "the toolbar, for several lines",
      content: `<p>|${LINE}</p><p>${MENTION}|</p>`,
      act: toggleCodeBlock,
      left: `<pre><code>${CODE}\n@Ada</code></pre>`,
    },
    { way: "the slash menu", content: `<p>|${LINE}</p>`, act: chooseCode, left: `<pre><code>${CODE}</code></pre>` },
    {
      way: "three backticks",
      content: `<p>|${LINE}</p>`,
      act: (editor) => typeText(editor, "``` "),
      left: `<pre><code>${CODE}</code></pre>`,
    },
    {
      way: "three tildes and a language",
      content: `<h2>|${LINE}</h2>`,
      act: (editor) => typeText(editor, "~~~js "),
      left: `<pre><code class="language-js">${CODE}</code></pre>`,
    },
    {
      way: "a command, but not in a block that cannot be code",
      content: `<p>|${LINE}</p><ul><li><p>${MENTION}|</p></li></ul>`,
      act: (editor) => editor.commands.setCodeBlock(),
      left: `<pre><code>${CODE}</code></pre><ul><li><p>${MENTION}</p></li></ul>`,
    },
    {
      way: "a command, for the item of a list",
      content: `<ul><li><p>a</p></li><li><p>|${LINE}</p></li></ul>`,
      act: (editor) => editor.commands.toggleCodeBlock(),
      left: `<ul><li><p>a</p></li></ul><pre><code>${CODE}</code></pre>`,
    },
    {
      way: "Backspace behind a code block",
      content: `<pre><code>run</code></pre><p>|${LINE}</p>`,
      act: (editor) => press(editor, "Backspace"),
      left: `<pre><code>run${CODE}</code></pre>`,
    },
    {
      way: "Delete at the end of a code block",
      content: `<pre><code>run|</code></pre><p>${LINE}</p>`,
      act: (editor) => press(editor, "Delete"),
      left: `<pre><code>run${CODE}</code></pre>`,
    },
  ])("are written out by $way, and one undo brings them back", async ({ content, act, left }) => {
    const editor = await open(content);
    const before = editor.getHTML();
    act(editor);
    expect(bare(editor.getHTML())).toBe(bare(left));
    const after = editor.getHTML();
    editor.commands.undo();
    expect(editor.getHTML()).toBe(before);
    editor.commands.redo();
    expect(editor.getHTML()).toBe(after);
  });

  it("come back with Backspace right after three backticks", async () => {
    const editor = await open(`<p>x</p><p>|${LINE}</p>`);
    typeText(editor, "``` ");
    press(editor, "Backspace");
    expect(bare(editor.getHTML())).toBe(bare(`<p>x</p><p>\`\`\` ${LINE}</p>`));
  });

  it.each([
    // the empty code block goes
    { content: `<pre><code></code></pre><p>|${LINE}</p>`, key: "Backspace", left: `<p>${LINE}</p>` },
    { content: `<pre><code>|</code></pre><p>${LINE}</p>`, key: "Delete", left: `<p>${LINE}</p>` },
    // the image is selected
    { content: `<p>x</p><hr><p>|${LINE}</p>`, key: "Backspace", left: `<p>x</p><p>${LINE}</p>` },
  ])("stay with $key in $content, which makes no code of them", async ({ content, key, left }) => {
    const editor = await open(content);
    press(editor, key);
    expect(bare(editor.getHTML()).replace(/<div data-type="horizontalRule">.*?<\/div>/, "")).toBe(bare(left));
  });
});

describe("what is copied in VS Code", () => {
  // The language is written into the class of the code: anything but one word is none.
  it.each([
    { mode: "typescript", type: "codeBlock", language: "typescript" },
    { mode: "x fixed inset-0", type: "paragraph", language: undefined },
  ])("is code in the language that it names, if it names one: $mode", async ({ mode, type, language }) => {
    const editor = await open("<p>|</p>");
    pasteFromVSCode(editor, mode, "a = 1");
    const { firstChild } = editor.state.doc;
    expect(firstChild!.textContent).toBe("a = 1");
    expect([firstChild!.type.name, firstChild!.attrs.language]).toEqual([type, language]);
  });
});
