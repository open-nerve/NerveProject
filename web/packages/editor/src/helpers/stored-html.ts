/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { JSONContent } from "@tiptap/core";
import { DOMParser as DocumentParser } from "@tiptap/pm/model";
import type { NodeType, Schema } from "@tiptap/pm/model";

// The elements ProseMirror's parser starts a new block for without a node of the schema (blockTags in
// prosemirror-model). Any other element without one is transparent to it: only a space keeps its text apart.
const CONTAINERS =
  "address,article,aside,blockquote,canvas,dd,div,dl,fieldset,figcaption,figure,footer,form,h1,h2,h3,h4,h5,h6,header," +
  "hgroup,hr,li,noscript,ol,output,p,pre,section,table,tfoot,ul";

const WHITESPACE = /[ \t\r\n\f]+/g;

// stands for an inline node without text, such as a mention, in the text of its line
const INLINE_NODE = "\uFFFC";

const elementsOf = (schema: Schema, kind: (type: NodeType) => boolean): string =>
  Object.values(schema.nodes)
    .filter(kind)
    .flatMap((type) => type.spec.parseDOM ?? [])
    .flatMap((rule) => rule.tag ?? [])
    .join(",");

/** Folds the whitespace of one line that holds a line break: to nothing at either end, to one space within. */
const foldLine = (line: (Text | typeof INLINE_NODE)[]) => {
  const text = line.map((part) => (part === INLINE_NODE ? part : part.data)).join("");
  const kept = text.split("");
  for (const { 0: run, index: start } of text.matchAll(WHITESPACE)) {
    if (!/[\r\n]/.test(run)) continue;
    const end = start + run.length;
    kept.fill("", start, end);
    if (start > 0 && end < text.length) kept[start] = " ";
  }
  let offset = 0;
  for (const part of line) {
    const { length } = part === INLINE_NODE ? part : part.data;
    if (part !== INLINE_NODE) part.data = kept.slice(offset, offset + length).join("");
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
  let line: Parameters<typeof foldLine>[0] = [];
  const endLine = () => {
    foldLine(line);
    line = [];
  };
  const read = (parent: Element) => {
    for (const child of parent.childNodes) {
      if (child instanceof Text) line.push(child);
      if (!(child instanceof Element)) continue;
      if (child.matches("br,pre")) endLine();
      // A checkbox is the state of its task, not part of its text, and neither is the space that sets it off.
      else if (child.matches("input")) {
        if (child.nextSibling instanceof Text) child.nextSibling.data = child.nextSibling.data.trimStart();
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
  foldLineBreaks(body, schema);
  return DocumentParser.fromSchema(schema).parse(body, { preserveWhitespace: true }).toJSON();
};
