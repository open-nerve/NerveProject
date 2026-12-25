/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Editor } from "@tiptap/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bare, createEditor, destroyEditors, selectBars } from "../editor-test-fixture";

/** jsdom lays nothing out. Here each text is a line of its own, below the one before it. */
beforeEach(() => {
  vi.spyOn(Range.prototype, "getClientRects").mockImplementation(function (this: Range) {
    const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let top = 0;
    while (texts.nextNode() && texts.currentNode !== this.startContainer) top += 20;
    return [{ top, bottom: top + 20, left: 0, right: 10, width: 10, height: 20 }] as unknown as DOMRectList;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  destroyEditors();
  document.body.replaceChildren();
});

const KEY_CODES = { ArrowUp: 38, ArrowDown: 40 };
type Key = keyof typeof KEY_CODES;

const press = (editor: Editor, key: Key) => {
  const event = new KeyboardEvent("keydown", { key, keyCode: KEY_CODES[key], bubbles: true, cancelable: true });
  editor.view.dom.dispatchEvent(event);
  return event;
};

const callout = (content: string) => `<div data-block-type="callout-component">${content}</div>`;
const table = (...rows: string[]) => `<table><tbody>${rows.join("")}</tbody></table>`;
const row = (...cells: string[]) => `<tr>${cells.map((cell) => `<td>${cell}</td>`).join("")}</tr>`;
const IMAGE = '<image-component id="i1" src="asset-1" width="10px" height="10px" aspectratio="1"></image-component>';

const open = async (content: string) => {
  const editor = await createEditor({ content });
  editor.view.focus();
  selectBars(editor);
  return editor;
};

describe.each([
  { name: "a callout", of: callout },
  { name: "the first and last row of a table", of: (content: string) => table(row(content, "<p>beside</p>")) },
  { name: "a callout in a table", of: (content: string) => table(row(callout(content))) },
  { name: "a table in a callout", of: (content: string) => callout(table(row("<p>beside</p>", content))) },
])("the up and down arrows in $name", ({ of }) => {
  // Where another line of it is further on, the browser moves the caret there.
  it.each<{ content: string; key: Key }>([
    { content: "<p>one|</p><p>two</p><p>three</p>", key: "ArrowDown" },
    { content: "<p>one</p><p>t|wo</p><p>three</p>", key: "ArrowDown" },
    { content: "<p>one</p><p>t|wo</p><p>three</p>", key: "ArrowUp" },
    { content: "<p>one</p><p>two</p><p>|three</p>", key: "ArrowUp" },
    { content: "<p>one|<br>two</p>", key: "ArrowDown" },
    { content: "<p>one<br>|two</p>", key: "ArrowUp" },
    { content: "<ul><li><p>one|</p><ul><li><p>two</p></li></ul></li></ul>", key: "ArrowDown" },
    { content: "<ul><li><p>one</p><ul><li><p>|two</p></li></ul></li></ul>", key: "ArrowUp" },
    { content: "<ul><li><p>one</p><ul><li><p>two|</p></li></ul></li><li><p>three</p></li></ul>", key: "ArrowDown" },
  ])("$key stays with $content", async ({ content, key }) => {
    const editor = await open(of(content));
    const { doc, selection } = editor.state;
    expect(press(editor, key).defaultPrevented).toBe(false);
    expect(editor.state.doc.eq(doc)).toBe(true);
    expect(editor.state.selection.eq(selection)).toBe(true);
  });

  // On its first or last line, a caret that has nowhere else to go gets a paragraph.
  it.each<{ content: string; key: Key }>([
    { content: "<p>one</p><p>two</p><p>t|hree</p>", key: "ArrowDown" },
    { content: "<p>o|ne</p><p>two</p><p>three</p>", key: "ArrowUp" },
    { content: "<p>one<br>|two</p>", key: "ArrowDown" },
    { content: "<p>one|<br>two</p>", key: "ArrowUp" },
    { content: "<ul><li><p>one</p><ul><li><p>|two</p></li></ul></li></ul>", key: "ArrowDown" },
    { content: "<ul><li><p>one|</p><ul><li><p>two</p></li></ul></li></ul>", key: "ArrowUp" },
    { content: "<p>|</p>", key: "ArrowDown" },
    { content: "<p>|</p>", key: "ArrowUp" },
  ])("$key leaves $content where the document ends", async ({ content, key }) => {
    const editor = await open(of(content));
    const before = editor.getHTML();
    expect(press(editor, key).defaultPrevented).toBe(true);
    const { selection, doc } = editor.state;
    expect(selection.$head.parent).toBe(key === "ArrowUp" ? doc.firstChild : doc.lastChild);
    expect(selection.$head.parent.type.name).toBe("paragraph");
    expect(editor.getHTML()).toBe(
      key === "ArrowUp"
        ? `<p class="editor-paragraph-block"></p>${before}`
        : `${before}<p class="editor-paragraph-block"></p>`
    );
    editor.commands.undo();
    expect(editor.getHTML()).toBe(before);
  });
});

/** Where the caret is: the text of its paragraph with a bar in it. */
const caret = ({ state }: Editor) => {
  const { $head } = state.selection;
  const { textContent } = $head.parent;
  return `${textContent.slice(0, $head.parentOffset)}|${textContent.slice($head.parentOffset)}`;
};

// Nothing is added, and no line of what is beyond is passed over.
it.each<{ content: string; key: Key; to: string | null }>([
  { content: `${callout("<p>i|n</p>")}<p>below</p>`, key: "ArrowDown", to: null },
  { content: `<p>above</p>${callout("<p>i|n</p>")}`, key: "ArrowUp", to: null },
  { content: `<p></p>${callout("<p>i|n</p>")}`, key: "ArrowUp", to: null },
  { content: `${callout(callout("<p>i|n</p>") + "<p>below</p>")}`, key: "ArrowDown", to: null },
  { content: `${table(row("<p>i|n</p>"))}<p>below</p>`, key: "ArrowDown", to: "|below" },
  { content: `<p>above</p>${table(row("<p>i|n</p>"))}`, key: "ArrowUp", to: "above|" },
  { content: `<p>above</p><p></p>${table(row("<p>i|n</p>"))}`, key: "ArrowUp", to: "|" },
  { content: `${callout(table(row("<p>i|n</p>")))}<p>below</p>`, key: "ArrowDown", to: "|below" },
  { content: table(row(callout("<p>i|n</p>")), row("<p>below</p>")), key: "ArrowDown", to: "|below" },
  { content: table(row("<p>above</p>"), row(callout("<p>i|n</p>"))), key: "ArrowUp", to: "|above" },
])("$key goes on from $content", async ({ content, key, to }) => {
  const editor = await open(content);
  const { doc, selection } = editor.state;
  const { defaultPrevented } = press(editor, key);
  expect(editor.state.doc.eq(doc)).toBe(true);
  // ProseMirror moves the caret out of a table, the browser out of a callout
  expect(defaultPrevented).toBe(to !== null);
  if (to === null) expect(editor.state.selection.eq(selection)).toBe(true);
  else expect(caret(editor)).toBe(to);
});

it("goes on in the quote that a table ends", async () => {
  const editor = await open(`<blockquote>${table(row("<p>i|n</p>"))}</blockquote><p>below</p>`);
  press(editor, "ArrowDown");
  expect(bare(editor.getHTML())).toMatch(/<\/table><p><\/p><\/blockquote><p>below<\/p>$/);
  expect(caret(editor)).toBe("|");
});

describe("an image that is selected", () => {
  const select = async (content: string) => {
    const editor = await createEditor({ content });
    editor.view.focus();
    editor.state.doc.descendants(({ type }, pos) => {
      if (type.name === "imageComponent") editor.commands.setNodeSelection(pos);
    });
    return editor;
  };

  it.each<{ content: string; key: Key; to: string; adds: boolean }>([
    { content: IMAGE, key: "ArrowUp", to: "|", adds: true },
    { content: IMAGE, key: "ArrowDown", to: "|", adds: true },
    { content: `${table(row(IMAGE))}<p>below</p>`, key: "ArrowDown", to: "|", adds: true },
    { content: `<p>above</p>${IMAGE}<p>below</p>`, key: "ArrowUp", to: "above|", adds: false },
    { content: `<p>above</p>${IMAGE}<p>below</p>`, key: "ArrowDown", to: "|below", adds: false },
  ])("$key from $content", async ({ content, key, to, adds }) => {
    const editor = await select(content);
    const { size } = editor.state.doc.content;
    expect(press(editor, key).defaultPrevented).toBe(true);
    expect(caret(editor)).toBe(to);
    expect(editor.state.doc.content.size).toBe(adds ? size + 2 : size);
  });
});

// It is let go of first.
it("adds nothing for text or cells that are selected", async () => {
  const editor = await open(table(row("<p>one</p>", "<p>|two|</p>")));
  const { doc } = editor.state;
  press(editor, "ArrowDown");
  expect(editor.state.doc.eq(doc)).toBe(true);
  editor.commands.setCellSelection({ anchorCell: 2, headCell: 9 });
  press(editor, "ArrowDown");
  expect(editor.state.doc.eq(doc)).toBe(true);
  expect(caret(editor)).toBe("|two");
});
