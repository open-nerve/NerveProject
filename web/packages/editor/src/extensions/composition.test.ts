/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Editor } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import { bare, createEditor, destroyEditors, selectBars, typeText } from "../editor-test-fixture";

afterEach(() => {
  destroyEditors();
  document.body.replaceChildren();
});

const MENTION = '<mention-component id="ada" entity_identifier="gone" entity_name="user_mention"></mention-component>';
const EMOJI = '<span data-name="smile" data-type="emoji">😄</span>';
const link = (text: string) => `<a href="https://x.test/a">${text}</a>`;

const open = async (content: string, toggled?: string) => {
  const editor = await createEditor({ content: `<p>${content}</p>` });
  selectBars(editor);
  if (toggled) editor.commands.toggleMark(toggled);
  editor.view.focus();
  return editor;
};
const start = ({ view }: Editor) => view.dom.dispatchEvent(new CompositionEvent("compositionstart"));
/** The element that the browser writes in, where its caret is. */
const writesIn = () => {
  const { focusNode } = document.getSelection()!;
  return focusNode instanceof Element ? focusNode : focusNode!.parentElement!;
};

describe.each([
  // the end of a link, or more than the text of one
  { content: `a ${link("b|c|")} d` },
  { content: `a |${link("bc")}| d` },
  { content: `a ${link("b|c")} d|` },
  { content: `a ${link("<code>b|c|</code>")} d` },
  { content: `${link("a|b")}<strong>c|d</strong>` },
  { content: link("a|b|<strong>cd</strong>") },
  { content: link("ab<strong>c|d|</strong>ef") },
  // with something in it that is no text
  { content: `a |${MENTION} b| c` },
  { content: `|${MENTION}|` },
  { content: `a|${EMOJI}|b` },
  { content: `a|b<br>c|d` },
  // right behind that, with nothing selected
  { content: `a ${MENTION}|` },
  // all that there is
  { content: "|<strong>ab</strong><em>cd</em>|" },
  // in a link, where it would be a text of its own
  { content: link("ab|<strong>cd</strong>ef") },
  { content: link("ab<strong>cd</strong>|ef") },
  { content: link("a|<br>b") },
  { content: link("a|b"), toggled: "bold" },
  { content: link("<code>a|b</code>"), toggled: "bold" },
])("what an input method composes at $content $toggled", ({ content, toggled }) => {
  it("is what a key would write there, and one undo takes it back", async () => {
    const byKey = await open(content, toggled);
    typeText(byKey, "中文");
    const composed = await open(content, toggled);
    const before = composed.getHTML();
    start(composed);
    typeText(composed, "中文");
    expect(bare(composed.getHTML())).toBe(bare(byKey.getHTML()));
    composed.commands.undo();
    expect(composed.getHTML()).toBe(before);
  });

  // It writes behind a link instead of at its end, and leaves what it had so far.
  it("is not written into a link that it would be at the end of", async () => {
    const editor = await open(content, toggled);
    start(editor);
    expect(editor.state.selection.empty).toBe(true);
    expect(writesIn().closest("a")).toBeNull();
  });
});

it("is not in the link that was composed in before", async () => {
  const editor = await open(`${link("ab|<strong>cd</strong>")} plain`);
  start(editor);
  typeText(editor, "中");
  editor.view.dom.dispatchEvent(new CompositionEvent("compositionend"));
  editor.commands.setTextSelection(8);
  start(editor);
  typeText(editor, "文");
  expect(bare(editor.getHTML())).toBe(`<p>${link("ab中<strong>cd</strong>")} p文lain</p>`);
});

it("leaves the heading that is written over a heading", async () => {
  const editor = await createEditor({ content: `<h2>|a <strong>b</strong>|</h2>` });
  selectBars(editor);
  start(editor);
  typeText(editor, "中");
  expect(bare(editor.getHTML())).toBe("<h2>中</h2>");
});

it.each([`a |b| c`, link("a|b|c"), "a <strong>|b|c</strong>"])(
  "leaves a piece of one text to the browser to write over: %s",
  async (content) => {
    const editor = await open(content);
    const { doc, selection } = editor.state;
    start(editor);
    expect(editor.state.doc.eq(doc)).toBe(true);
    expect(editor.state.selection.eq(selection)).toBe(true);
  }
);
