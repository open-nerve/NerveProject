/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Editor, JSONContent } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { EditorState, NodeSelection, TextSelection } from "@tiptap/pm/state";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createEditor, destroyEditors, press } from "../editor-test-fixture";

// What Backspace and Delete do where one block ends and the next begins. A document is written as its blocks,
// "ul(li(p:a) li(p:b)) callout(p:|c)": the bar is the caret, and a * is before what is selected whole.

const TYPES: Record<string, string> = {
  p: "paragraph",
  h: "heading",
  code: "codeBlock",
  ul: "bulletList",
  ol: "orderedList",
  li: "listItem",
  tasks: "taskList",
  task: "taskItem",
  quote: "blockquote",
  callout: "calloutComponent",
  table: "table",
  row: "tableRow",
  cell: "tableCell",
  image: "imageComponent",
  rule: "horizontalRule",
};
const NAMES = Object.fromEntries(Object.entries(TYPES).map(([name, type]) => [type, name]));

// A Mac, where the two keys go by more names. The keymaps look for one as they load.
vi.hoisted(() => Object.defineProperty(navigator, "platform", { value: "MacIntel" }));

let editor: Editor;
beforeEach(async () => {
  editor = await createEditor();
});
afterEach(() => destroyEditors());

/** The document that is written so, its bar left in. */
function parse(written: string) {
  const inside: JSONContent[] = [{ type: "doc", content: [] }];
  for (const token of written.match(/[^\s()]+\(?|\)/g) ?? []) {
    if (token === ")") {
      inside.pop();
      continue;
    }
    const [name, text] = token.replace("(", "").split(":");
    const node: JSONContent = { type: TYPES[name!], content: text ? [{ type: "text", text }] : [] };
    inside.at(-1)!.content!.push(node);
    if (token.endsWith("(")) inside.push(node);
  }
  const doc: Node = editor.schema.nodeFromJSON(inside[0]);
  doc.check();
  return doc;
}

const show = (doc: Node, caret?: number) =>
  editor.view.updateState(
    EditorState.create({
      doc,
      plugins: editor.state.plugins,
      selection: caret === undefined ? undefined : TextSelection.create(doc, caret),
    })
  );

/** Puts the document in the editor, with the caret where its bar is. */
function open(written: string) {
  show(parse(written));
  let bar = 0;
  editor.state.doc.descendants((node, pos) => {
    if (node.text?.includes("|")) bar = pos + node.text.indexOf("|");
  });
  show(editor.state.tr.delete(bar, bar + 1).doc, bar);
}

/** The editor's document, as it is written here. */
function read() {
  const { doc, selection } = editor.state;
  const selected = selection instanceof NodeSelection ? selection.from : undefined;
  const { $cursor } = selection as TextSelection;
  const write = (node: Node, start: number): string => {
    const blocks: string[] = [];
    node.forEach((block, offset) => {
      const at = start + offset;
      const caret = $cursor?.parent === block ? $cursor.parentOffset : -1;
      const text = block.textContent;
      const holds = block.isTextblock
        ? `:${caret < 0 ? text : `${text.slice(0, caret)}|${text.slice(caret)}`}`
        : block.isAtom
          ? ""
          : `(${write(block, at + 1)})`;
      blocks.push(`${at === selected ? "*" : ""}${NAMES[block.type.name]}${holds}`);
    });
    return blocks.join(" ");
  };
  return write(doc, 0);
}

it.each<[what: string, before: string, after: string]>([
  ["a paragraph", "p:a callout(p:|b)", "p:a| callout(p:b)"],
  ["a list's last item", "ul(li(p:a) li(p:b)) callout(p:|c)", "ul(li(p:a) li(p:b|)) callout(p:c)"],
  ["an item's last paragraph", "ul(li(p:a p:b)) callout(p:|c)", "ul(li(p:a p:b|)) callout(p:c)"],
  ["the deepest item", "ul(li(p:a ul(li(p:b)))) callout(p:|c)", "ul(li(p:a ul(li(p:b|)))) callout(p:c)"],
  ["a quote's last paragraph", "quote(p:a p:b) callout(p:|c)", "quote(p:a p:b|) callout(p:c)"],
  ["another callout's", "callout(p:a) callout(p:|b p:c)", "callout(p:a|) callout(p:b p:c)"],
  ["a code block", "code:a callout(h:|b)", "code:a| callout(h:b)"],
  ["what is above the quote that it begins", "p:a quote(callout(p:|b))", "p:a| quote(callout(p:b))"],
  ["an image, selected", "p:a image callout(p:|b)", "p:a *image callout(p:b)"],
  ["the image that an item ends with", "ul(li(p:a image)) callout(p:|b)", "ul(li(p:a *image)) callout(p:b)"],
  ["a table, selected", "table(row(cell(p:a))) callout(p:|b)", "*table(row(cell(p:a))) callout(p:b)"],
  ["nothing, at the top", "callout(p:|a) p:b", "callout(p:|a) p:b"],
  [
    "nothing, at the top of a cell",
    "table(row(cell(p:a) cell(callout(p:|b))))",
    "table(row(cell(p:a) cell(callout(p:|b))))",
  ],
])("Backspace at a callout's start goes to %s", (_what, before, after) => {
  open(before);
  press(editor, "Backspace");
  expect(read()).toBe(after);
});

it("Backspace right after '# ' became a heading at a callout's start first takes that back", () => {
  open("p:a callout(p:#| p:b)");
  const { view } = editor;
  const { from } = view.state.selection;
  view.someProp("handleTextInput", (handle) => handle(view, from, from, " ", () => view.state.tr.insertText(" ")));
  expect(read()).toBe("p:a callout(h:| p:b)");
  press(editor, "Backspace");
  expect(editor.getText()).toContain("# ");
});

it.each<[what: string, before: string, after: string]>([
  ["takes one with nothing in it away", "p:a callout(p:|)", "p:a p:|"],
  ["joins its second paragraph to the first", "p:a callout(p:b p:|c)", "p:a callout(p:b|c)"],
  ["leaves what is inside of a text to the browser", "p:a callout(p:b|c)", "p:a callout(p:b|c)"],
])("Backspace elsewhere in a callout %s", (_what, before, after) => {
  open(before);
  press(editor, "Backspace");
  expect(read()).toBe(after);
});

it.each<[key: "Backspace" | "h", held: KeyboardEventInit]>([
  ["Backspace", { shiftKey: true }],
  ["Backspace", { altKey: true }],
  ["Backspace", { metaKey: true }],
  ["h", { ctrlKey: true }],
])("%s with %j at a callout's start does what Backspace alone does", (key, held) => {
  open("ul(li(p:a)) callout(p:|b)");
  press(editor, key, held);
  expect(read()).toBe("ul(li(p:a|)) callout(p:b)");
});
