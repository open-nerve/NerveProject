/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Editor } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import { bare, createEditor, destroyEditors, pasteText, selectBars, typeText } from "../editor-test-fixture";

afterEach(() => {
  destroyEditors();
  document.body.replaceChildren();
});

const open = async (content: string) => {
  const editor = await createEditor({ content });
  editor.view.focus();
  selectBars(editor);
  return editor;
};

const press = (editor: Editor, key: string) =>
  editor.view.dom.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));

/** What an input method writes at the caret, one state of it after the other. ProseMirror reads each from the page. */
const compose = ({ view }: Editor, ...states: string[]) => {
  const { domObserver } = view as unknown as { domObserver: { flush: () => void } };
  const selection = document.getSelection()!;
  let length = 0;
  view.dom.dispatchEvent(new CompositionEvent("compositionstart"));
  for (const state of states) {
    const text = selection.focusNode as Text;
    const start = selection.focusOffset - length;
    text.replaceData(start, length, state);
    length = state.length;
    selection.collapse(text, start + length);
    domObserver.flush();
  }
  view.dom.dispatchEvent(new CompositionEvent("compositionend"));
};

const nested = (depth: number) => `<p>${"<sup>".repeat(depth)}deep${"</sup>".repeat(depth)}</p>`;

describe("inline tags that the editor has no button for", () => {
  it.each([
    "<p>2<sup>10</sup> bytes of H<sub>2</sub>O</p>",
    '<p><abbr title="Hypertext">HTML</abbr>, <kbd>Ctrl</kbd>+<kbd>C</kbd>, <small>small print</small></p>',
    // equal ones in one another
    "<p>x<sup>y<sup>2</sup></sup></p>",
    "<p><q>they said <q>no</q> to it</q></p>",
    '<p><small title="a">b<small title="b">c</small></small></p>',
    "<p><ruby>字<rp>(</rp><rt>zì</rt><rp>)</rp></ruby></p>",
    // one element around text in several styles, none for each piece
    "<p><mark>a <strong>b</strong> <code>c</code> d</mark></p>",
    '<p><a href="https://x.test/a">CO<sub>2</sub> now</a></p>',
    "<h2>2<sup>10</sup></h2><ul><li><p><ins>new</ins></p></li></ul>",
  ])("are written back as they were once something else is typed: %s", async (html) => {
    const editor = await open(`${html}<p>|</p>`);
    typeText(editor, "x");
    expect(bare(editor.getHTML())).toBe(`${html}<p>x</p>`);
  });

  it("go to each block that they are around", async () => {
    const editor = await open("<ins><p>|a</p><p>b</p></ins>");
    expect(bare(editor.getHTML())).toBe("<p><ins>a</ins></p><p><ins>b</ins></p>");
  });

  it("take in no more of what is pasted than the tag and its title", async () => {
    const editor = await open("<p>|</p>");
    pasteText(
      editor,
      '<p>2<sup tag="script" level="7" class="x" style="top: 0" onclick="boom()" title="ten">10</sup></p>',
      "text/html"
    );
    expect(editor.getHTML()).toBe('<p class="editor-paragraph-block">2<sup title="ten">10</sup></p>');
  });

  it("are written as no element but one of them", async () => {
    const editor = await open("<p>|x|</p>");
    editor.commands.setMark("inlineTag", { tag: "script" });
    expect(bare(editor.getHTML())).toBe("<p><span>x</span></p>");
    expect(editor.view.dom.querySelector("script")).toBeNull();
  });

  it("are kept eight deep, and the text at any depth", async () => {
    const editor = await open(`${nested(300)}<p>|</p>`);
    expect(bare(editor.getHTML())).toBe(`${nested(8)}<p></p>`);
  });

  // The server keeps eight elements around a text that HTML opens again in each block. The other styles are six of them.
  it.each([
    { stored: "<tt><tt><tt>a</tt>b</tt>c</tt>", left: "<tt><tt>ab</tt>c</tt>" },
    { stored: "<small>a<tt>b<small>c</small></tt></small>", left: "<small>a<tt>bc</tt></small>" },
    {
      stored: "<small><sup><tt><sub><small><q>a</q></small></sub></tt></sup></small>",
      left: "<small><sup><tt><sub><q>a</q></sub></tt></sup></small>",
    },
    { stored: "<small>a</small> <small>b</small> <tt>c</tt>", left: "<small>a</small> <small>b</small> <tt>c</tt>" },
  ])("are kept two deep where they are small or tt: $stored", async ({ stored, left }) => {
    const editor = await open(`<p>${stored}</p><p>|</p>`);
    expect(bare(editor.getHTML())).toBe(`<p>${left}</p><p></p>`);
  });

  it.each([
    { caret: "behind one", content: "<p>2<sup>10|</sup></p>", left: "<p>2<sup>10</sup>x</p>" },
    { caret: "before one", content: "<p><sup>|10</sup></p>", left: "<p>x<sup>10</sup></p>" },
    { caret: "in one", content: "<p>2<sup>1|0</sup></p>", left: "<p>2<sup>1x0</sup></p>" },
    { caret: "between two", content: "<p><kbd>a|</kbd><sup>b</sup></p>", left: "<p><kbd>a</kbd>x<sup>b</sup></p>" },
  ])("take in what is typed in them, not at their ends: $caret", async ({ content, left }) => {
    const editor = await open(content);
    typeText(editor, "x");
    expect(bare(editor.getHTML())).toBe(left);
  });

  // While text is composed, ProseMirror takes the elements around it out of what it has drawn, and draws the rest anew next
  // to them. It then reads them from the page, where they have other neighbours than in the document.
  it.each([
    "<mark>hello <strong>wor|ld</strong></mark> tail",
    "<mark>hello <strong>wor|ld</strong> more</mark>",
    "東<ruby>京<rt>きょ|う</rt></ruby>に",
    "x<sup>a<sup>b|b</sup></sup>",
    "<small>x<tt>a|a</tt></small>",
  ])("stay around a text that an input method writes in them: %s", async (stored) => {
    const editor = await open(`<p>${stored}</p>`);
    compose(editor, "n", "ni", "你");
    expect(bare(editor.getHTML())).toBe(`<p>${stored.replace("|", "你")}</p>`);
  });

  it("stay around it in one that is not kept, too", async () => {
    const editor = await open("<p><small>a<tt>b<small>c<kbd>d|d</kbd></small></tt></small></p>");
    compose(editor, "n", "ni", "你");
    expect(bare(editor.getHTML())).toBe("<p><small>a<tt>bc<kbd>d你d</kbd></tt></small></p>");
  });

  it("stay on both lines that Enter makes of one, and end where the second begins", async () => {
    const editor = await open("<p><small>one|two</small></p>");
    press(editor, "Enter");
    expect(bare(editor.getHTML())).toBe("<p><small>one</small></p><p><small>two</small></p>");
    typeText(editor, "x");
    expect(bare(editor.getHTML())).toBe("<p><small>one</small></p><p>x<small>two</small></p>");
  });
});
