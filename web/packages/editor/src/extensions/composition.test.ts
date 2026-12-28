/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Editor } from "@tiptap/core";
import { afterEach, describe, expect, it, vi } from "vitest";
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

/** Composes a text, and waits until ProseMirror and its plugins are done with it. */
const compose = async (editor: Editor, text: string) => {
  start(editor);
  // as the browser writes it, in one go
  const { from, to } = editor.state.selection;
  editor.view.dispatch(editor.state.tr.insertText(text, from, to));
  const during = bare(editor.getHTML());
  editor.view.dom.dispatchEvent(new CompositionEvent("compositionend"));
  await new Promise((resolve) => setTimeout(resolve, 60));
  return during;
};

describe("an address that an input method writes", () => {
  const ADDRESS = '<a href="https://x.test/a">https://x.test/a</a>';

  it.each([
    { content: "|", text: "https://x.test/a ", left: `${ADDRESS} ` },
    { content: "a |b", text: "看 https://x.test/a ", left: `a 看 ${ADDRESS} b` },
    // it is a link once a space is behind it, as one that is typed
    { content: "a |", text: "https://x.test/a", left: "a https://x.test/a" },
    { content: "<code>a|b</code>", text: "https://x.test/a ", left: "<code>ahttps://x.test/a b</code>" },
  ])("becomes a link when it is done, with the space behind it: $text at $content", async ({ content, text, left }) => {
    const editor = await open(content);
    const updated = vi.fn();
    editor.on("update", ({ editor: { state } }) => updated(state.doc));
    const before = editor.getHTML();
    expect(await compose(editor, text)).not.toContain("<a");
    expect(bare(editor.getHTML())).toBe(`<p>${left}</p>`);
    // which is told, to be saved
    expect(updated.mock.lastCall![0]).toBe(editor.state.doc);
    editor.commands.undo();
    expect(editor.getHTML()).toBe(before);
  });

  it("becomes one also when the space comes after it", async () => {
    const editor = await open("|");
    await compose(editor, "https://x.test/a");
    typeText(editor, " ");
    expect(bare(editor.getHTML())).toBe(`<p>${ADDRESS} </p>`);
  });

  it("stays as it is while the next text is composed", async () => {
    const editor = await open("|");
    start(editor);
    editor.view.dispatch(editor.state.tr.insertText("https://x.test/a "));
    editor.view.dom.dispatchEvent(new CompositionEvent("compositionend"));
    start(editor);
    const { doc } = editor.state;
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(editor.state.doc).toBe(doc);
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
