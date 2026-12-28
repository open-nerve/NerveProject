/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Editor } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { afterEach, describe, expect, it } from "vitest";
import { createEditor, destroyEditors, selectBars } from "../../editor-test-fixture";

// What Backspace and Delete do at the two ends of a list's item. A document is written as its lines: "- a" is an item,
// indented under the one it is in; "  b" after it, a second paragraph of that item; "c", a paragraph of no list. The bar
// is the caret, or each end of what is selected.

afterEach(() => destroyEditors());

const KINDS = [
  { kind: "a bulleted list", list: "<ul>", item: "<li>" },
  { kind: "a to-do list", list: '<ul data-type="taskList">', item: '<li data-type="taskItem" data-checked="false">' },
];
const LINE = /^( *)(- )?(.*)$/;

/** The document of the lines, as HTML. */
function written(lines: string[], { list, item }: (typeof KINDS)[number]) {
  let html = "";
  let depth = 0;
  const closeTo = (to: number) => {
    for (; depth > to; depth--) html += "</li></ul>";
  };
  for (const line of lines) {
    const [, indent, bullet, text] = LINE.exec(line)!;
    const level = indent!.length / 2 + (bullet ? 1 : 0);
    if (bullet && level > depth) {
      html += list + item;
      depth = level;
    } else {
      closeTo(level);
      if (bullet) html += `</li>${item}`;
    }
    html += `<p>${text}</p>`;
  }
  closeTo(0);
  return html;
}

/** The editor's document as its lines, the caret in it. */
function read({ state: { doc, selection } }: Editor) {
  const lines: string[] = [];
  const walk = (node: Node, start: number, level: number) =>
    node.forEach((child, offset, index) => {
      const at = start + offset + 1;
      if (!child.isTextblock) return walk(child, at, level + (child.type.name.endsWith("Item") ? 1 : 0));
      const caret = selection.from - at;
      const text = child.textContent;
      const shown = caret >= 0 && caret <= text.length ? `${text.slice(0, caret)}|${text.slice(caret)}` : text;
      const bullet = level > 0 && index === 0;
      lines.push("  ".repeat(bullet ? level - 1 : level) + (bullet ? "- " : "") + shown);
    });
  walk(doc, 0, 0);
  return lines;
}

const KEYS = { Backspace: 8, Delete: 46 };
const press = ({ view }: Editor, key: keyof typeof KEYS, held: KeyboardEventInit = {}) =>
  view.dom.dispatchEvent(
    new KeyboardEvent("keydown", { key, keyCode: KEYS[key], bubbles: true, cancelable: true, ...held })
  );

type Row = [what: string, before: string[], after: string[]];

const BACKSPACE: Row[] = [
  ["takes the first item out of the list", ["- |a", "- b"], ["|a", "- b"]],
  ["takes the only item out, a paragraph above it staying one of its own", ["x", "- |a"], ["x", "|a"]],
  ["takes a later item out, the list ending above it", ["- a", "- |b"], ["- a", "|b"]],
  ["takes an empty item out, its list ending above it", ["- a", "- |"], ["- a", "|"]],
  ["takes an item out below those nested in the one above it", ["- a", "  - b", "- |c"], ["- a", "  - b", "|c"]],
  ["makes the only nested item a paragraph of the item it is in", ["- a", "  - |b"], ["- a", "  |b"]],
  ["makes a nested item a paragraph of the one above it", ["- a", "  - b", "  - |c"], ["- a", "  - b", "    |c"]],
  ["leaves the items below a nested one nested where they are", ["- a", "  - |b", "  - c"], ["- a", "  |b", "  - c"]],
  [
    "makes an item with items of its own a paragraph of the one above, which takes them",
    ["- a", "- |b", "  - c"],
    ["- a", "  |b", "  - c"],
  ],
  [
    "joins a nested item with items of its own to the text before it, those moving up one level",
    ["- a", "  - |b", "    - c"],
    ["- a|b", "  - c"],
  ],
  ["joins an item's second paragraph to its first", ["- a", "  |b"], ["- a|b"]],
  ["joins the paragraph after a list to its last item", ["- a", "- b", "|c"], ["- a", "- b|c"]],
  ["joins it to the last item, however deep that is", ["- a", "  - b", "|c"], ["- a", "  - b|c"]],
  ["takes away an empty paragraph after a list", ["- a", "|"], ["- a|"]],
  ["takes away what is selected across items, and joins what is left", ["- a|x", "- y|b"], ["- a|b"]],
  ["takes away what is selected from an item's start, and leaves the item", ["- a", "- |bc|"], ["- a", "- |"]],
  ["takes away what is selected in a paragraph after a list, which stays out of it", ["- a", "|bc|"], ["- a", "|"]],
];
const DELETE: Row[] = [
  ["joins the next item to this one", ["- a|", "- b"], ["- a|b"]],
  ["makes the only item nested in this one a paragraph of it", ["- a|", "  - b"], ["- a|", "  b"]],
  [
    "makes the first item nested in this one a paragraph of it, the others staying nested",
    ["- a|", "  - b", "  - c"],
    ["- a|", "  b", "  - c"],
  ],
  ["brings the item after a nested list into that list", ["- a", "  - b|", "- c"], ["- a", "  - b|", "  - c"]],
  ["brings the paragraph after a list into the list", ["- a|", "b"], ["- a|", "- b"]],
  ["does nothing at the end of the document", ["- a|"], ["- a|"]],
];
/** What the keys leave to the browser, which takes away the character beside the caret. */
const LEFT: [key: keyof typeof KEYS, lines: string[]][] = [
  ["Backspace", ["- a|b"]],
  ["Backspace", ["- ab|", "- c"]],
  ["Delete", ["- a|b"]],
  ["Delete", ["- a", "- |bc"]],
];

describe.each(KINDS)("in $kind", (kind) => {
  const open = async (lines: string[]) => {
    const editor = await createEditor({ content: written(lines, kind) });
    selectBars(editor);
    return editor;
  };

  it.each(BACKSPACE)("Backspace %s", async (_what, before, after) => {
    const editor = await open(before);
    expect(press(editor, "Backspace")).toBe(false);
    expect(read(editor)).toEqual(after);
  });

  it.each(DELETE)("Delete %s", async (_what, before, after) => {
    const editor = await open(before);
    expect(press(editor, "Delete")).toBe(false);
    expect(read(editor)).toEqual(after);
  });

  it.each(LEFT)("%s inside a text, in %j, is the browser's", async (key, lines) => {
    const editor = await open(lines);
    expect(press(editor, key)).toBe(true);
    expect(read(editor)).toEqual(lines);
  });

  // ⌘ and Ctrl take a word or a line away in a text; at an item's end they do what the key does alone
  it.each([
    ["Backspace", ["- a", "- |b"], ["- a", "|b"]],
    ["Delete", ["- a|", "- b"], ["- a|b"]],
  ] as const)("%s with Ctrl does the same, in %j", async (key, before, after) => {
    const editor = await open([...before]);
    expect(press(editor, key, { ctrlKey: true })).toBe(false);
    expect(read(editor)).toEqual(after);
  });

  it("one undo brings back what Backspace took apart", async () => {
    const editor = await open(["- a", "- |b", "  - c"]);
    press(editor, "Backspace");
    editor.commands.undo();
    expect(read(editor).map((line) => line.replace("|", ""))).toEqual(["- a", "- b", "  - c"]);
  });
});

it("Backspace right after '- ' became a list first takes that back", async () => {
  const editor = await createEditor({ content: "<p>-|</p>" });
  selectBars(editor);
  const { view } = editor;
  const { from } = view.state.selection;
  view.someProp("handleTextInput", (handle) => handle(view, from, from, " ", () => view.state.tr.insertText(" ")));
  expect(read(editor)).toEqual(["- |"]);
  press(editor, "Backspace");
  expect(editor.getText()).toBe("- ");
});
