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
  ["a text", "p:a callout(p:| p:b)", "p:a callout(p:|b)"],
  ["a text, at the top", "callout(p:| p:b) p:c", "callout(p:|b) p:c"],
  ["a list", "p:a callout(p:| ul(li(p:b)))", "p:a callout(ul(li(p:|b)))"],
  // which the next Backspace is not to delete
  ["an image", "p:a callout(p:| image p:b)", "p:a| callout(image p:b)"],
  ["an image, at the top", "callout(p:| image)", "callout(*image)"],
])("Backspace in a callout's first paragraph takes it away while it is empty, above %s", (_what, before, after) => {
  open(before);
  const whole = read();
  press(editor, "Backspace");
  expect(read()).toBe(after);
  editor.commands.undo();
  expect(read()).toBe(whole);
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

it.each(["table(row(cell(p:|)) row(cell(p:a)))", "table(row(cell(p:|) cell(p:a)))"])(
  "Backspace in an empty cell of a table with another, %s, leaves the table as it is",
  (before) => {
    open(before);
    press(editor, "Backspace");
    press(editor, "Backspace");
    expect(read()).toBe(before);
  }
);

it.each<[before: string, after: string, afterNext: string]>([
  [
    "p:a| callout(table(row(cell(p:b) cell(p:c))) p:d)",
    "p:a callout(*table(row(cell(p:b) cell(p:c))) p:d)",
    "p:a callout(p:|d)",
  ],
  ["p:a| quote(table(row(cell(p:b))) p:c)", "p:a quote(*table(row(cell(p:b))) p:c)", "p:a quote(p:|c)"],
  ["p:a| callout(quote(table(row(cell(p:b)))))", "p:a callout(quote(*table(row(cell(p:b)))))", "p:a|"],
  // an empty paragraph goes itself
  [
    "p:| callout(table(row(cell(p:a))) p:b)",
    "callout(table(row(cell(p:|a))) p:b)",
    "callout(table(row(cell(p:|a))) p:b)",
  ],
  // an image is no table: it goes at once
  ["p:a| image p:b", "p:a| p:b", "p:a|b"],
  // inside of a text the browser takes the letter
  [
    "p:a|b callout(table(row(cell(p:c))))",
    "p:a|b callout(table(row(cell(p:c))))",
    "p:a|b callout(table(row(cell(p:c))))",
  ],
  // the next cell is no block below
  [
    "table(row(cell(p:a|) cell(table(row(cell(p:b))))))",
    "table(row(cell(p:a|) cell(table(row(cell(p:b))))))",
    "table(row(cell(p:a|) cell(table(row(cell(p:b))))))",
  ],
])("Delete above a block that begins with a table selects the table alone, in %s", (before, after, afterNext) => {
  open(before);
  press(editor, "Delete");
  expect(read()).toBe(after);
  press(editor, "Delete");
  expect(read()).toBe(afterNext);
});

/** Selects the whole of the cell that holds the bar, as a drag over its edge does. */
function openCell(written: string) {
  open(written);
  const { $from } = editor.state.selection;
  const cell = $from.before(-1);
  editor.commands.setCellSelection({ anchorCell: cell, headCell: cell });
}

it.each<[what: string, before: string, presses: 1 | 2, after: string]>([
  ["keeps what its text says", "table(row(cell(p:|a)))", 2, "table(row(cell(p:|a)))"],
  ["joins its second paragraph to the first", "table(row(cell(p:a p:|b)))", 1, "table(row(cell(p:a|b)))"],
  ["joins one to an empty one", "table(row(cell(p: p:|)))", 1, "table(row(cell(p:|)))"],
  ["keeps the image in it", "table(row(cell(p:| image)))", 2, "table(row(cell(p:| image)))"],
  ["takes the table away once there is nothing in it", "p:a table(row(cell(p:|))) p:b", 2, "p:a p:|b"],
])("Backspace in a table of one cell %s", (_what, before, presses, after) => {
  open(before);
  for (let count = 0; count < presses; count++) press(editor, "Backspace");
  expect(read()).toBe(after);
});

it.each<["Backspace" | "Delete", KeyboardEventInit]>([
  ["Backspace", {}],
  ["Delete", {}],
  ["Backspace", { altKey: true }],
  ["Delete", { altKey: true }],
])(
  "%s with %j on a selected cell takes out the image that is all it holds, and its row once it is empty",
  (key, held) => {
    openCell("table(row(cell(p:a)) row(cell(image p:|)))");
    press(editor, key, held);
    expect(read()).toBe("table(row(cell(p:a)) row(cell(p:)))");
    press(editor, key, held);
    expect(read().replace("|", "")).toBe("table(row(cell(p:a)))");
  }
);

// Every block beside every other, and each inside of what can hold it, beside a paragraph. The x are letters, each its own.
const BLOCKS = [
  "p:x",
  "p:",
  "h:x",
  "code:x",
  "ul(li(p:x) li(p:x))",
  "ol(li(p:x) li(p:x))",
  "tasks(task(p:x) task(p:x))",
  "ul(li(p:x ul(li(p:x))))",
  "quote(p:x)",
  "quote(p:x p:x)",
  "callout(p:x)",
  "callout(p:x p:x)",
  "callout(table(row(cell(p:x) cell(p:x))) p:x)",
  "table(row(cell(p:x) cell(p:x)))",
  "table(row(cell(p:x)))",
  "image",
  "rule",
];
const HOLDERS = ["quote(_)", "callout(_)", "ul(li(p:x _))", "table(row(cell(_)))", "table(row(cell(p: _)))"];
const DOCUMENTS = [
  ...BLOCKS.flatMap((above) => BLOCKS.map((below) => `${above} ${below}`)),
  ...HOLDERS.flatMap((holder) =>
    BLOCKS.map((block) => holder.replace("_", block)).flatMap((held) => [`p:x ${held}`, `${held} p:x`])
  ),
].map((written) => {
  let letter = 0;
  return written.replace(/:x/g, () => `:${String.fromCharCode(97 + letter++)}`);
});

// Thousands of presses take a second or two, and more on a machine that is busy.
const SWEEP_TIMEOUT = 30_000;

type Deleting = "Backspace" | "Delete";
/** Opens each of the documents with the caret in each of its texts, where the key goes on into the block beside it. */
function* carets(key: Deleting) {
  for (const written of DOCUMENTS) {
    const doc = parse(written);
    const texts: number[] = [];
    doc.descendants((block, pos) => {
      if (block.isTextblock) texts.push(key === "Backspace" ? pos + 1 : pos + 1 + block.content.size);
    });
    for (const caret of texts) {
      show(doc, caret);
      const { state } = editor;
      yield { before: read(), reopen: () => editor.view.updateState(state) };
    }
  }
}

/** All there is to lose, in its order, and where: the letters, the images and the rules. */
function contentOf(doc: Node) {
  const content: { what: string; pos: number }[] = [];
  doc.descendants((node, pos) => {
    if (node.isText)
      for (const [index, letter] of [...node.text!].entries()) content.push({ what: letter, pos: pos + index });
    else if (node.isAtom) content.push({ what: NAMES[node.type.name]!, pos });
  });
  return content;
}
const said = (content: { what: string }[]) => content.map(({ what }) => what).join(" ");

// What ProseMirror does with a block that no text can be joined to is left to it: an image or a rule right beside the
// caret goes at once; a table is selected, and what is selected goes with the next press.
it.each<[Deleting]>([["Backspace"], ["Delete"]])(
  "%s, pressed on wherever two blocks meet, takes away nothing but an image, a rule or a table, and changes no order",
  (key) => {
    const wrong: string[] = [];
    const selected = new Set<string>();
    for (const { before } of carets(key))
      for (let presses = 0; presses < 4; presses++) {
        const { doc, selection } = editor.state;
        const content = contentOf(doc);
        const beside =
          key === "Backspace"
            ? content.findLast(({ pos }) => pos < selection.from)
            : content.find(({ pos }) => pos >= selection.from);
        const goes = (one: (typeof content)[number]) =>
          selection instanceof NodeSelection
            ? one.pos >= selection.from && one.pos < selection.to
            : selection.empty && one === beside && one.what.length > 1;
        press(editor, key);
        const left = said(contentOf(editor.state.doc));
        if (left !== said(content) && left !== said(content.filter((one) => !goes(one))))
          wrong.push(`${before} -> ${read()}`);
        const { selection: after } = editor.state;
        if (after instanceof NodeSelection) {
          selected.add(NAMES[after.node.type.name]!);
          // the block beyond the caret, never the one the caret was in
          if (selection instanceof TextSelection && selection.from > after.from && selection.from < after.to)
            wrong.push(`${before} -> ${read()}, which held the caret`);
        }
      }
    expect(wrong).toEqual([]);
    expect([...selected].toSorted()).toEqual(["image", "rule", "table"]);
  },
  SWEEP_TIMEOUT
);

it.each<[Deleting, [key: Parameters<typeof press>[1], held: KeyboardEventInit][]]>([
  [
    "Backspace",
    [
      ["Backspace", { shiftKey: true }],
      ["Backspace", { altKey: true }],
      ["Backspace", { metaKey: true }],
      ["h", { ctrlKey: true }],
    ],
  ],
  [
    "Delete",
    [
      ["Delete", { altKey: true }],
      ["Delete", { metaKey: true }],
      ["d", { ctrlKey: true }],
      ["d", { altKey: true }],
      ["Backspace", { ctrlKey: true, altKey: true }],
    ],
  ],
])(
  "%s by its other names, with Option or Command too, does the same there",
  (key, others) => {
    const wrong: string[] = [];
    for (const { before, reopen } of carets(key)) {
      press(editor, key);
      const after = read();
      for (const [other, held] of others) {
        reopen();
        press(editor, other, held);
        if (read() !== after) wrong.push(`${JSON.stringify(held)} ${other}: ${before} -> ${read()}, not ${after}`);
      }
    }
    expect(wrong).toEqual([]);
  },
  SWEEP_TIMEOUT
);
