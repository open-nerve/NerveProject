/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { JSONContent } from "@tiptap/core";
import { DOMParser as DocumentParser } from "@tiptap/pm/model";
import type { NodeType, Schema } from "@tiptap/pm/model";
// extensions
import { startsWithImage } from "@/extensions/image/extension-config";
import { checkboxOf } from "@/extensions/task-list";

// The elements ProseMirror's parser starts a new block for without a node of the schema (blockTags in
// prosemirror-model). Any other element without one is transparent to it: only a space keeps its text apart.
const CONTAINERS =
  "address,article,aside,blockquote,canvas,dd,div,dl,fieldset,figcaption,figure,footer,form,h1,h2,h3,h4,h5,h6,header," +
  "hgroup,hr,li,noscript,ol,output,p,pre,section,table,tfoot,ul";

// Blocks to a browser, and to the server, which ends a word at them; the parser is transparent to them.
const BLOCKS_WITHOUT_A_NODE = "caption,center,details,dt,nav,summary";

const WHITESPACE = /[ \t\r\n\f]+/g;

// What a line holds besides its texts, as it counts in the text of the line: an inline node, such as a mention, as one
// character, and the checkbox that the line starts with as none.
const INLINE_NODE = "\uFFFC";
const CHECKBOX = "";
type Line = (Text | typeof INLINE_NODE | typeof CHECKBOX)[];

const elementsOf = (schema: Schema, kind: (type: NodeType) => boolean): string =>
  Object.values(schema.nodes)
    .filter(kind)
    .flatMap((type) => type.spec.parseDOM ?? [])
    .flatMap((rule) => rule.tag ?? [])
    .join(",");

/** Makes the blocks that the parser is transparent to <div>s, so that their texts stay apart from those beside them. */
const makeBlocks = (body: HTMLElement) => {
  for (const element of body.querySelectorAll(BLOCKS_WITHOUT_A_NODE)) {
    const block = body.ownerDocument.createElement("div");
    while (element.firstChild) block.append(element.firstChild);
    element.replaceWith(block);
  }
};

/** Whether a list item begins with a block that is no paragraph. */
const startsWithBlock = (item: Element, blocks: string, inlineNodes: string) => {
  const nodes = item.ownerDocument.createTreeWalker(item, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let node = nodes.nextNode(); node; node = nodes.nextNode()) {
    if (!(node instanceof Element)) {
      if (node.textContent?.trim()) return false;
    } else if (node.matches("p")) return startsWithImage(node);
    else if (node.matches(blocks)) return true;
    else if (node.matches(inlineNodes)) return false;
  }
  return false;
};

/** Gives an item that begins with another block the paragraph it lacks. The parser would end the list at that block. */
const beginItems = (body: HTMLElement, schema: Schema) => {
  const blocks = elementsOf(schema, (type) => type.isInGroup("block"));
  const inlineNodes = elementsOf(schema, (type) => type.isInline);
  for (const item of body.querySelectorAll("li"))
    if (startsWithBlock(item, blocks, inlineNodes)) item.prepend(body.ownerDocument.createElement("p"));
};

/** Makes a checkbox that is no task's a character of its text. It has no node, and would go with the next edit. */
const writeCheckboxes = (body: HTMLElement) => {
  const ofTasks = new Set<Element | undefined>(Array.from(body.querySelectorAll("li"), checkboxOf));
  for (const checkbox of body.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'))
    if (!ofTasks.has(checkbox)) checkbox.replaceWith(checkbox.checked ? "\u2611" : "\u2610");
};

const isBlank = (line: Line) =>
  line.every((part) => (typeof part === "string" ? part === CHECKBOX : !/[^ \t\r\n\f]/.test(part.data)));

/**
 * Folds the whitespace of one line that holds a line break: to nothing at either end, to one space within. After the
 * checkbox that a line starts with it goes in any case: it sets off the checkbox, which is no part of the text.
 */
const foldLine = (line: Line) => {
  const text = line.map((part) => (typeof part === "string" ? part : part.data)).join("");
  const kept = text.split("");
  for (const { 0: run, index: start } of text.matchAll(WHITESPACE)) {
    if (!/[\r\n]/.test(run) && !(start === 0 && line[0] === CHECKBOX)) continue;
    const end = start + run.length;
    kept.fill("", start, end);
    if (start > 0 && end < text.length) kept[start] = " ";
  }
  let offset = 0;
  for (const part of line) {
    const { length } = typeof part === "string" ? part : part.data;
    if (typeof part !== "string") part.data = kept.slice(offset, offset + length).join("");
    offset += length;
  }
};

/**
 * Takes the layout out of HTML that others wrote. A line break outside <pre>, and the spaces around it, mean there what
 * they mean to a browser. Spaces without a line break stay: the editor stores the ones that were typed as they are.
 */
const foldLineBreaks = (body: HTMLElement, schema: Schema) => {
  const blocks = `${CONTAINERS},${elementsOf(schema, (type) => type.isBlock)}`;
  const inlineNodes = elementsOf(schema, (type) => type.isInline);
  let line: Line = [];
  const endLine = () => {
    foldLine(line);
    line = [];
  };
  const read = (parent: Element) => {
    for (const child of parent.childNodes) {
      if (child instanceof Text) line.push(child);
      if (!(child instanceof Element)) continue;
      if (child.matches("br,pre")) endLine();
      else if (child.matches("input")) {
        // Within a line, the space beside an input of another kind is the one between two words.
        if (!isBlank(line)) continue;
        endLine(); // so that a long row of checkboxes is not read again at each of them
        line.push(CHECKBOX);
      } else if (child.matches(inlineNodes)) line.push(INLINE_NODE);
      else if (child.matches(blocks)) {
        endLine();
        read(child);
        endLine();
      } else read(child);
    }
  };
  read(body);
  endLine();
};

/** The document that stored HTML describes, as TipTap takes one. */
export const readStoredHTML = (html: string, schema: Schema): JSONContent => {
  // the explicit body keeps the spaces a text without a block starts with
  const { body } = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  makeBlocks(body);
  writeCheckboxes(body);
  beginItems(body, schema);
  foldLineBreaks(body, schema);
  return DocumentParser.fromSchema(schema).parse(body, { preserveWhitespace: true }).toJSON();
};
