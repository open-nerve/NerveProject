/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Mark, Node, Schema } from "@tiptap/pm/model";
import { TextSelection } from "@tiptap/pm/state";
import type { Transaction } from "@tiptap/pm/state";
// constants
import { CORE_EXTENSIONS } from "@/constants/extension";
// extensions
import { findLinksAtEnd } from "@/extensions/custom-link/helpers/find-links";

const LINE_BREAK = /\r\n?|\n/g;

export const hasLineBreak = (text: string) => /[\r\n]/.test(text);

/** The nodes of each line of a text. An address that a line ends with is a link, as one typed before Enter. */
export const readLines = (schema: Schema, text: string, marks: readonly Mark[] = []): Node[][] => {
  const link = schema.marks[CORE_EXTENSIONS.CUSTOM_LINK];
  const takesLinks = !marks.some(({ type }) => type === link || type.spec.code);
  const lines = text.split(LINE_BREAK);
  return Array.from(lines, (line, index) => {
    const nodes: Node[] = [];
    let from = 0;
    const add = (to: number, itsMarks: readonly Mark[]) => {
      if (to > from) nodes.push(schema.text(line.slice(from, to), itsMarks));
      from = to;
    };
    const links = takesLinks && index < lines.length - 1 ? findLinksAtEnd(line) : [];
    for (const address of links) {
      add(address.from, marks);
      add(address.to, link.create({ href: address.href }).addToSet(marks));
    }
    add(line.length, marks);
    return nodes;
  });
};

/** The nodes of a text that is not code, where a line break is a node. */
export const readBrokenLines = (schema: Schema, text: string, marks?: readonly Mark[]): Node[] => {
  const nodes: Node[] = [];
  for (const [index, line] of readLines(schema, text, marks).entries()) {
    if (index) nodes.push(schema.nodes[CORE_EXTENSIONS.HARD_BREAK].create());
    nodes.push(...line);
  }
  return nodes;
};

/**
 * Nodes with the lines of a text, and what they take the place of: the text, from `start` on, and what is around it, from
 * `from` to `to`.
 */
type Lines = { from: number; to: number; start: number; text: string; nodes: Node[] };

/**
 * Puts the lines in their places, which are in document order, each text in one step: with a step for every line, the time
 * that it takes grows with the square of their number. The end of a line and the start of the next are `breakSize` apart
 * in the nodes. The selection stays at the characters that it is at.
 */
export const replaceLines = (tr: Transaction, places: Lines[], breakSize: number): Transaction => {
  const { selection } = tr;
  for (const { from, to, nodes } of places.toReversed()) tr.replaceWith(from, to, nodes);
  if (!(selection instanceof TextSelection)) return tr;
  const moved = (pos: number) => {
    const place = places.find(({ start, text }) => pos >= start && pos <= start + text.length);
    if (!place) return tr.mapping.map(pos);
    const breaks = place.text.slice(0, pos - place.start).match(LINE_BREAK) ?? [];
    const shift = breaks.reduce((sum, { length }) => sum + breakSize - length, 0);
    return tr.mapping.map(place.from, -1) + pos - place.from + shift;
  };
  return tr.setSelection(TextSelection.create(tr.doc, moved(selection.anchor), moved(selection.head)));
};
