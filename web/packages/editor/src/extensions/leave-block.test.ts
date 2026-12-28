/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Editor } from "@tiptap/core";
import { GapCursor } from "@tiptap/pm/gapcursor";
import { NodeSelection } from "@tiptap/pm/state";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  bare,
  createEditor,
  destroyEditors,
  press as pressDeleting,
  selectBars,
  typeText,
} from "../editor-test-fixture";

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

const code = (content: string) => `<pre><code>${content}</code></pre>`;

const open = async (content: string) => {
  const editor = await createEditor({ content });
  editor.view.focus();
  selectBars(editor);
  return editor;
};

/** The arrow takes the caret to the end of the document. Nothing changes until a letter is typed there. */
const leaves = (editor: Editor, key: Key) => {
  const before = editor.getHTML();
  const { doc } = editor.state;
  for (let presses = 0; presses < 2; presses++) {
    press(editor, key);
    expect(editor.state.doc).toBe(doc);
    expect(editor.state.selection).toEqual(new GapCursor(doc.resolve(key === "ArrowUp" ? 0 : doc.content.size)));
  }
  typeText(editor, "ab");
  const paragraph = '<p class="editor-paragraph-block">ab</p>';
  expect(editor.getHTML()).toBe(key === "ArrowUp" ? paragraph + before : before + paragraph);
  editor.commands.undo();
  expect(editor.getHTML()).toBe(before);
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

  // On its first or last line, a caret that has nowhere else to go gets a place for a paragraph.
  it.each<{ content: string; key: Key }>([
    { content: "<p>one</p><p>two</p><p>t|hree</p>", key: "ArrowDown" },
    { content: "<p>o|ne</p><p>two</p><p>three</p>", key: "ArrowUp" },
    { content: "<p>one<br>|two</p>", key: "ArrowDown" },
    { content: "<p>one|<br>two</p>", key: "ArrowUp" },
    { content: "<ul><li><p>one</p><ul><li><p>|two</p></li></ul></li></ul>", key: "ArrowDown" },
    { content: "<ul><li><p>one|</p><ul><li><p>two</p></li></ul></li></ul>", key: "ArrowUp" },
    { content: "<p>|</p>", key: "ArrowDown" },
    { content: "<p>|</p>", key: "ArrowUp" },
  ])("$key leaves $content where the document ends", async ({ content, key }) => leaves(await open(of(content)), key));
});

it.each<{ content: string; key: Key }>([
  { content: code("o|ne"), key: "ArrowUp" },
  { content: code("o|ne"), key: "ArrowDown" },
  { content: `${code("o|ne")}<p>below</p>`, key: "ArrowUp" },
  { content: `<p>above</p>${code("o|ne")}`, key: "ArrowDown" },
  { content: table(row("<p>beside</p>", code("o|ne"))), key: "ArrowUp" },
  { content: table(row("<p>beside</p>", code("o|ne"))), key: "ArrowDown" },
])("$key leaves code where the document ends: $content", async ({ content, key }) => leaves(await open(content), key));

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

it.each([
  { what: "a quote that a table ends", content: `<blockquote>${table(row("<p>i|n</p>"))}</blockquote>` },
  { what: "a quote that code ends", content: `<blockquote>${code("i|n")}</blockquote>` },
  { what: "a callout that code ends", content: callout(code("i|n")) },
  { what: "an item that code ends", content: `<ul><li><p>a</p>${code("i|n")}</li></ul>` },
])("goes on in $what, and then below it", async ({ content }) => {
  const editor = await open(`${content}<p>below</p>`);
  const { doc } = editor.state;
  press(editor, "ArrowDown");
  const { selection } = editor.state;
  expect(selection).toBeInstanceOf(GapCursor);
  expect([selection.$head.depth > 0, selection.$head.nodeAfter]).toEqual([true, null]);
  press(editor, "ArrowDown");
  expect(editor.state.doc).toBe(doc);
  expect(caret(editor)).toBe("|below");
});

it("goes from code in a cell to the cell below, as from another text", async () => {
  const editor = await open(table(row(code("i|n"), "<p>beside</p>"), row("<p>below</p>", "<p></p>")));
  press(editor, "ArrowDown");
  expect(editor.state.selection).not.toBeInstanceOf(GapCursor);
});

/** Out of the block that the document begins or ends with. */
const leave = async (block: string, key: Key) => {
  const editor = await open(key === "ArrowUp" ? `${block}<p>x</p>` : `<p>x</p>${block}`);
  press(editor, key);
  return editor;
};

// A press after this one is to take a letter, not the block with all that is in it.
it.each<{ block: string; key: Key; by: "Backspace" | "Delete" }>([
  { block: callout("<p>i|n</p>"), key: "ArrowDown", by: "Backspace" },
  { block: callout("<p>i|n</p>"), key: "ArrowUp", by: "Delete" },
  { block: code("i|n"), key: "ArrowDown", by: "Backspace" },
  { block: code("i|n"), key: "ArrowUp", by: "Delete" },
])("$by goes back into $block after $key", async ({ block, key, by }) => {
  const editor = await leave(block, key);
  const { doc } = editor.state;
  pressDeleting(editor, by);
  expect(editor.state.doc).toBe(doc);
  expect(caret(editor)).toBe(key === "ArrowDown" ? "in|" : "|in");
});

it.each<{ key: Key; by: "Backspace" | "Delete" }>([
  { key: "ArrowDown", by: "Backspace" },
  { key: "ArrowUp", by: "Delete" },
])("$by selects a table after $key", async ({ key, by }) => {
  const editor = await leave(table(row("<p>i|n</p>")), key);
  pressDeleting(editor, by);
  expect((editor.state.selection as NodeSelection).node.type.name).toBe("table");
});

it.each<{ key: Key; by: "Backspace" | "Delete" }>([
  { key: "ArrowUp", by: "Backspace" },
  { key: "ArrowDown", by: "Delete" },
])("$by does nothing where nothing is, after $key", async ({ key, by }) => {
  const editor = await leave(callout("<p>i|n</p>"), key);
  const { doc, selection } = editor.state;
  pressDeleting(editor, by);
  expect([editor.state.doc, editor.state.selection]).toEqual([doc, selection]);
});

// Otherwise what is composed there would go on in the callout.
it("has the browser's caret where ours is, and keeps ours when the browser says so", async () => {
  const editor = await leave(callout("<p>in|</p>"), "ArrowDown");
  const { selection } = editor.state;
  const { node, offset } = editor.view.domAtPos(selection.head);
  const shown = document.getSelection()!;
  expect([shown.anchorNode, shown.anchorOffset, shown.isCollapsed]).toEqual([node, offset, true]);
  document.dispatchEvent(new Event("selectionchange"));
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(editor.state.selection).toBe(selection);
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

  it.each<Key>(["ArrowUp", "ArrowDown"])("is left by $0 where the document ends", async (key) =>
    leaves(await select(IMAGE), key)
  );

  it.each<{ content: string; key: Key; to: string }>([
    { content: `<p>above</p>${IMAGE}<p>below</p>`, key: "ArrowUp", to: "above|" },
    { content: `<p>above</p>${IMAGE}<p>below</p>`, key: "ArrowDown", to: "|below" },
  ])("$key from $content", async ({ content, key, to }) => {
    const editor = await select(content);
    const { doc } = editor.state;
    expect(press(editor, key).defaultPrevented).toBe(true);
    expect(editor.state.doc).toBe(doc);
    expect(caret(editor)).toBe(to);
  });

  it("goes on in the cell that it ends", async () => {
    const editor = await select(`${table(row(IMAGE))}<p>below</p>`);
    press(editor, "ArrowDown");
    typeText(editor, "ab");
    expect(bare(editor.getHTML())).toMatch(/<\/image-component><p>ab<\/p><\/td>/);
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
