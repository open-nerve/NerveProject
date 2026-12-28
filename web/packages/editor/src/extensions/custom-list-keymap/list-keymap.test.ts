/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Editor } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { NodeSelection } from "@tiptap/pm/state";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createEditor, destroyEditors, press, selectBars } from "../../editor-test-fixture";

// What Backspace and Delete do at the two ends of a list's item. A document is written as its lines: "- a" is an item,
// indented under the one it is in; "  b" after it, a second paragraph of that item; "c", a paragraph of no list. The bar
// is the caret, or each end of what is selected.

afterEach(() => {
  destroyEditors();
  vi.unstubAllGlobals();
});

const KINDS = [
  { kind: "a bulleted list", list: "<ul>", item: "<li>", end: "</li></ul>" },
  { kind: "an ordered list", list: "<ol>", item: "<li>", end: "</li></ol>" },
  {
    kind: "a to-do list",
    list: '<ul data-type="taskList">',
    item: '<li data-type="taskItem" data-checked="false">',
    end: "</li></ul>",
  },
];
type Kind = (typeof KINDS)[number];
const LINE = /^( *)(- )?(.*)$/;

/** The document of the lines, as HTML; each level's list is of the next of the kinds. */
function written(lines: string[], ...kinds: Kind[]) {
  const kindAt = (level: number) => kinds[(level - 1) % kinds.length]!;
  let html = "";
  let depth = 0;
  const closeTo = (to: number) => {
    for (; depth > to; depth--) html += kindAt(depth).end;
  };
  for (const line of lines) {
    const [, indent, bullet, text] = LINE.exec(line)!;
    const level = indent!.length / 2 + (bullet ? 1 : 0);
    if (bullet && level > depth) {
      html += kindAt(level).list + kindAt(level).item;
      depth = level;
    } else {
      closeTo(level);
      if (bullet) html += `</li>${kindAt(level).item}`;
    }
    html += `<p>${text}</p>`;
  }
  closeTo(0);
  return html;
}

/** The editor's document as its lines, the caret in it; what is no text is written as its name, with a * once selected. */
function read({ state: { doc, selection } }: Editor) {
  const lines: string[] = [];
  const selected = selection instanceof NodeSelection ? selection.from : undefined;
  const walk = (node: Node, start: number, level: number) =>
    node.forEach((child, offset, index) => {
      const at = start + offset + 1;
      if (!child.isTextblock && !child.isAtom) {
        if (at - 1 === selected) lines.push(`* ${child.type.name}`);
        return walk(child, at, level + (child.type.name.endsWith("Item") ? 1 : 0));
      }
      const caret = selection.from - at;
      const text = child.isAtom ? child.type.name : child.textContent;
      const hasCaret = selected === undefined && caret >= 0 && caret <= text.length && !child.isAtom;
      const shown = hasCaret ? `${text.slice(0, caret)}|${text.slice(caret)}` : text;
      const bullet = level > 0 && index === 0;
      const mark = at - 1 === selected ? "*" : "";
      lines.push("  ".repeat(bullet ? level - 1 : level) + (bullet ? "- " : "") + mark + shown);
    });
  walk(doc, 0, 0);
  return lines;
}

type Row = [what: string, before: string[], after: string[]];

const BACKSPACE: Row[] = [
  ["takes the first item out of the list", ["- |a", "- b"], ["|a", "- b"]],
  ["takes the only item out, a paragraph above it staying one of its own", ["x", "- |a"], ["x", "|a"]],
  ["takes the first item out from above its own items", ["- |a", "  - b", "- c"], ["|a", "- b", "- c"]],
  ["takes it out below a paragraph too, which is not selected", ["x", "- |a", "  - b"], ["x", "|a", "- b"]],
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
  ["does so with a nested one", ["- a", "  - b", "  - |c", "    - d"], ["- a", "  - b", "    |c", "    - d"]],
  [
    "makes the first nested item a paragraph of the item it is in, which takes its items",
    ["- a", "  - |b", "    - c", "  - d"],
    ["- a", "  |b", "  - c", "  - d"],
  ],
  ["does so with the only one", ["- a", "  - |b", "    - c"], ["- a", "  |b", "  - c"]],
  ["does so with its other paragraphs", ["- a", "  - |b", "    - c", "    d"], ["- a", "  |b", "  - c", "  d"]],
  [
    "does so where it has another paragraph alone",
    ["- a", "  - |b", "    c", "  - d"],
    ["- a", "  |b", "  c", "  - d"],
  ],
  ["joins it to the item with the next press", ["- a", "  |b", "  - c", "  - d"], ["- a|b", "  - c", "  - d"]],
  ["joins an item's second paragraph to its first", ["- a", "  |b"], ["- a|b"]],
  ["joins the paragraph after a list to its last item", ["- a", "- b", "|c"], ["- a", "- b|c"]],
  ["joins it to the last item, however deep that is", ["- a", "  - b", "|c"], ["- a", "  - b|c"]],
  [
    "joins it to the last text, where an item goes on after its own items",
    ["- a", "  - b", "  c", "|d"],
    ["- a", "  - b", "  c|d"],
  ],
  ["joins it to the last item in an item too", ["- a", "  - b", "  |c"], ["- a", "  - b|c"]],
  ["takes away an empty paragraph after a list", ["- a", "|"], ["- a|"]],
  ["takes away what is selected across items, and joins what is left", ["- a|x", "- y|b"], ["- a|b"]],
  ["takes away what is selected from an item's start, and leaves the item", ["- a", "- |bc|"], ["- a", "- |"]],
  ["takes away what is selected in a paragraph after a list, which stays out of it", ["- a", "|bc|"], ["- a", "|"]],
];
const DELETE: Row[] = [
  ["joins the next item to this one", ["- a|", "- b"], ["- a|b"]],
  ["joins the next item, which keeps its own items", ["- a|", "- b", "  - c"], ["- a|b", "  - c"]],
  ["joins the only item nested in this one", ["- a|", "  - b"], ["- a|b"]],
  [
    "joins the first item nested in this one, the others staying nested",
    ["- a|", "  - b", "  - c"],
    ["- a|b", "  - c"],
  ],
  [
    "joins the first nested item where it has items of its own, which stay",
    ["- a|", "  - b", "    - c", "      - d", "  - e", "- f"],
    ["- a|b", "  - c", "    - d", "  - e", "- f"],
  ],
  [
    "joins it with its other paragraphs behind",
    ["- a|", "  - b", "    c", "    - d", "  - e"],
    ["- a|b", "  c", "  - d", "  - e"],
  ],
  [
    "joins the item after a nested list to the last one in it",
    ["- a", "  - b|", "- c", "- d"],
    ["- a", "  - b|c", "- d"],
  ],
  ["joins it with its items, which stay its own", ["- a", "  - b|", "- c", "  - d"], ["- a", "  - b|c", "    - d"]],
  ["joins an item's second paragraph to its first", ["- a|", "  b"], ["- a|b"]],
  ["joins the paragraph after a nested list to the last item in it", ["- a", "  - b|", "  c"], ["- a", "  - b|c"]],
  ["joins the paragraph after a list to its last item", ["- a|", "b", "- c"], ["- a|b", "- c"]],
  ["joins the first item to the paragraph above the list", ["x|", "- a", "- b"], ["x|a", "- b"]],
  ["joins it where it has items of its own, which stay", ["x|", "- a", "  - b", "- c"], ["x|a", "- b", "- c"]],
  ["takes an empty paragraph away above the list, which stays", ["|", "- a", "  - b"], ["- |a", "  - b"]],
  ["takes an empty item away below this one", ["- a|", "- "], ["- a|"]],
  ["brings the next item up into an empty one", ["- |", "- b", "  - c"], ["- |b", "  - c"]],
  ["does nothing at the end of the document", ["- a|"], ["- a|"]],
  ["takes away what is selected across items, and joins what is left", ["- a|x", "- y|b"], ["- a|b"]],
  [
    "takes away what is selected to an item's end, and nothing after it",
    ["- a|b|", "  - c", "    - d"],
    ["- a|", "  - c", "    - d"],
  ],
];
/** What the keys leave to the browser, which takes away the character beside the caret. */
const LEFT: [key: "Backspace" | "Delete", lines: string[]][] = [
  ["Backspace", ["- a|b"]],
  ["Backspace", ["- ab|", "- c"]],
  ["Delete", ["- a|b"]],
  ["Delete", ["- a|b", "- c"]],
  ["Delete", ["a|b", "- c"]],
  ["Delete", ["- a", "- |bc"]],
];

/** Every document of so many lines, or fewer, each named by its letter: an item, or a paragraph of any item it can be in. */
function* documents(most: number, lines: string[] = [], deepest = 0): Generator<string[]> {
  if (lines.length) yield lines;
  if (lines.length === most) return;
  const letter = "abcd"[lines.length]!;
  for (let level = 0; level <= deepest; level++) {
    const indent = "  ".repeat(level);
    yield* documents(most, [...lines, `${indent}- ${letter}`], level + 1);
    yield* documents(most, [...lines, indent + letter], level);
  }
}
const barAt = (lines: string[], line: number, key: "Backspace" | "Delete") =>
  lines.map((text, index) => (index !== line ? text : key === "Delete" ? `${text}|` : text.replace(/\w$/, "|$&")));
const lettersOf = (lines: string[]) => lines.join("").replace(/[^a-d]/g, "");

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

  it.each([
    ["Backspace", ["- a", "- |b", "  - c"]],
    ["Backspace", ["- a", "  - |b", "    - c"]],
    ["Delete", ["- a|", "  - b", "    - c", "  - d"]],
  ] as const)("one undo brings back what %s took apart, in %j", async (key, before) => {
    const editor = await open([...before]);
    press(editor, key);
    editor.commands.undo();
    expect(read(editor).map((line) => line.replace("|", ""))).toEqual(before.map((line) => line.replace("|", "")));
  });
});

// Wherever the lines are, a press at the end of one takes a line break and no letter away: ProseMirror's own keys, where
// they find nothing to join, select the block beyond, which the next press deletes.
describe.each([
  ...KINDS.map((kind) => [kind.kind, [kind]] as const),
  ["lists of two kinds in turn", [KINDS[0]!, KINDS[2]!]] as const,
])("in every document of up to three lines, of %s", (_name, kinds) => {
  it("Delete joins the next line to the caret's, and leaves the others", async () => {
    const editor = await createEditor();
    for (const lines of documents(3))
      for (let line = 0; line < lines.length - 1; line++) {
        editor.commands.setContent(written(barAt(lines, line, "Delete"), ...kinds));
        selectBars(editor);
        press(editor, "Delete");
        const texts = lines.map((text) => text.at(-1)!);
        texts.splice(line, 2, `${texts[line]}|${texts[line + 1]}`);
        expect(
          read(editor).map((text) => text.replace(/^[- ]+/, "")),
          lines.join(" / ")
        ).toEqual(texts);
      }
  });

  it("Backspace, pressed on, takes no letter away and selects nothing", async () => {
    const editor = await createEditor();
    for (const lines of documents(3))
      for (let line = 0; line < lines.length; line++) {
        editor.commands.setContent(written(barAt(lines, line, "Backspace"), ...kinds));
        selectBars(editor);
        // until its text has joined another
        for (
          let presses = 0;
          presses < 4 &&
          read(editor)
            .join()
            .includes(`|${lines[line]!.at(-1)}`);
          presses++
        ) {
          const { selection } = editor.state;
          if (selection.$from.parentOffset > 0) break;
          press(editor, "Backspace");
          expect(lettersOf(read(editor)), lines.join(" / ")).toBe(lettersOf(lines));
          expect(editor.state.selection.empty, lines.join(" / ")).toBe(true);
        }
      }
  });
});

const IMAGE = '<image-component src="11111111-1111-4111-8111-111111111111" id="one" width="100px"></image-component>';

// what is no text is selected first, as it is outside of lists, and the next press takes it away
it.each<[key: "Backspace" | "Delete", content: string, after: string[], afterNext: string[]]>([
  ["Delete", `<ul><li><p>a|</p></li></ul>${IMAGE}<p>b</p>`, ["- a", "*imageComponent", "b"], ["- a", "|b"]],
  ["Backspace", `<ul><li><p>a</p>${IMAGE}</li></ul><p>|b</p>`, ["- a", "  *imageComponent", "b"], ["- a", "|b"]],
])("%s selects an image beside the text, in %s", async (key, content, after, afterNext) => {
  const editor = await createEditor({ content });
  selectBars(editor);
  press(editor, key);
  expect(read(editor)).toEqual(after);
  press(editor, key);
  expect(read(editor)).toEqual(afterNext);
});

it("Delete below no list is ProseMirror's: a quote's first paragraph leaves the quote", async () => {
  const editor = await createEditor({ content: "<p>a|</p><blockquote><p>b</p><p>c</p></blockquote>" });
  selectBars(editor);
  press(editor, "Delete");
  expect(read(editor)).toEqual(["a|", "b", "c"]);
});

const cells = (first: string) =>
  `<table><tbody><tr><td>${first}</td><td><ul><li><p>b</p></li></ul></td></tr></tbody></table>`;

it("Delete at the end of a cell's list does not reach into the next cell", async () => {
  const editor = await createEditor({ content: cells("<ul><li><p>a|</p></li></ul>") });
  selectBars(editor);
  const before = editor.getHTML();
  press(editor, "Delete");
  expect(editor.getHTML()).toBe(before);
});

// The other keys that take away on a Mac, a word or a line or one letter, are ProseMirror's too at a text's end.
describe("on a Mac", () => {
  it.each<[key: Parameters<typeof press>[1], held: KeyboardEventInit, before: string[], after: string[]]>([
    ["Backspace", { shiftKey: true }, ["x", "- |a", "  - b"], ["x", "|a", "- b"]],
    ["Backspace", { altKey: true }, ["x", "- |a", "  - b"], ["x", "|a", "- b"]],
    ["Delete", { altKey: true }, ["- a|", "  - b", "    - c"], ["- a|b", "  - c"]],
    ["d", { ctrlKey: true }, ["- a|", "  - b", "    - c"], ["- a|b", "  - c"]],
  ])("%s with %j does what the key alone does", async (key, held, before, after) => {
    vi.stubGlobal("navigator", { ...navigator, platform: "MacIntel", userAgent: navigator.userAgent });
    const editor = await createEditor({ content: written(before, KINDS[0]!) });
    selectBars(editor);
    expect(press(editor, key, held)).toBe(false);
    expect(read(editor)).toEqual(after);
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

/** Presses Tab, or Shift+Tab. True where the browser may go on to the next control, or the one before. */
const tab = (editor: Editor, shiftKey: boolean) =>
  editor.view.dom.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Tab", keyCode: 9, shiftKey, bubbles: true, cancelable: true })
  );

describe.each(KINDS)("Tab in $kind", (kind) => {
  it.each<[held: "Tab" | "Shift+Tab", before: string[], after: string[] | "leaves"]>([
    ["Tab", ["- a", "- |b"], ["- a", "  - |b"]],
    // one press too many
    ["Tab", ["- a", "  - |b"], ["- a", "  - |b"]],
    // nothing is above it that it could go under
    ["Tab", ["- |a", "- b"], "leaves"],
    ["Shift+Tab", ["- a", "  - |b"], ["- a", "- |b"]],
    ["Shift+Tab", ["- |a", "- b"], ["|a", "- b"]],
    ["Tab", ["- a", "|b"], "leaves"],
    ["Shift+Tab", ["- a", "|b"], "leaves"],
  ])("%s at %j: %j", async (held, before, after) => {
    const editor = await createEditor({ content: written(before, kind) });
    selectBars(editor);
    expect(tab(editor, held === "Shift+Tab")).toBe(after === "leaves");
    expect(read(editor)).toEqual(after === "leaves" ? before : after);
  });
});

// Nothing that is not said here changes, and a caret that stays stays where it was.
it.each<{ at: string; forth: "leaves" | "stays"; back: "leaves" | "stays"; content: string }>([
  { at: "a paragraph", forth: "leaves", back: "leaves", content: "<p>|a</p>" },
  { at: "a heading", forth: "leaves", back: "leaves", content: "<h1>a|</h1>" },
  { at: "a quote", forth: "leaves", back: "leaves", content: "<blockquote><p>a|</p></blockquote>" },
  {
    at: "a callout",
    forth: "leaves",
    back: "leaves",
    content: '<div data-block-type="callout-component"><p>a|</p></div>',
  },
  { at: "lines of code that are selected", forth: "stays", back: "stays", content: "<pre><code>|a\nb|</code></pre>" },
])("Tab $forth and Shift+Tab $back in $at", async ({ forth, back, content }) => {
  const editor = await createEditor({ content });
  selectBars(editor);
  const { doc, selection } = editor.state;
  expect([tab(editor, false), tab(editor, true)]).toEqual([forth === "leaves", back === "leaves"]);
  expect([editor.state.doc, editor.state.selection]).toEqual([doc, selection]);
});

it("Tab is a character in code, and Shift+Tab stays there", async () => {
  const editor = await createEditor({ content: "<pre><code>a|b</code></pre>" });
  selectBars(editor);
  expect([tab(editor, false), tab(editor, true)]).toEqual([false, false]);
  expect(editor.getText()).toBe("a\tb");
});

it("Tab goes on to the next cell from a list's first item, and Shift+Tab leaves from the first cell", async () => {
  const editor = await createEditor({ content: cells("<ul><li><p>a|</p></li></ul>") });
  selectBars(editor);
  const { doc } = editor.state;
  expect(tab(editor, false)).toBe(false);
  expect(editor.state.selection.$head.parent.textContent).toBe("b");
  expect(editor.state.doc).toBe(doc);
  const first = await createEditor({ content: "<table><tbody><tr><td><p>a|</p></td></tr></tbody></table>" });
  selectBars(first);
  expect(tab(first, true)).toBe(true);
});
