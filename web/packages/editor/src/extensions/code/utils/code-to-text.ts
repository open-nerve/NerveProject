/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Attrs, Node, NodeType } from "@tiptap/pm/model";
import type { EditorState, Transaction } from "@tiptap/pm/state";
// constants
import { CORE_EXTENSIONS } from "@/constants/extension";
// helpers
import { readBrokenLines, readLines, replaceLines } from "@/helpers/replace-lines";

/** The code blocks that are selected, or that the caret is in; none if a text that is no code is selected, too. */
const selectedCode = ({ doc, selection }: Pick<EditorState, "doc" | "selection">) => {
  const blocks: { node: Node; pos: number }[] = [];
  let isAllCode = true;
  doc.nodesBetween(selection.from, selection.to, (node, pos) => {
    if (!node.isTextblock) return;
    if (node.type.name === CORE_EXTENSIONS.CODE_BLOCK) blocks.push({ node, pos });
    else isAllCode = false;
  });
  return isAllCode ? blocks : [];
};

const replaceCode = (
  tr: Transaction,
  blocks: { node: Node; pos: number }[],
  write: (text: string) => Node[],
  breakSize: number
) =>
  replaceLines(
    tr,
    blocks.map(({ node, pos }) => ({
      from: pos,
      to: pos + node.nodeSize,
      start: pos + 1,
      text: node.textContent,
      nodes: write(node.textContent),
    })),
    breakSize
  );

/** Makes a paragraph of each line of the code that is selected. */
export const codeToParagraphs = (tr: Transaction): Transaction => {
  const { schema } = tr.doc.type;
  const paragraph = schema.nodes[CORE_EXTENSIONS.PARAGRAPH];
  const write = (text: string) => readLines(schema, text).map((line) => paragraph.create(null, line));
  // out of a paragraph and into the next
  return replaceCode(tr, selectedCode(tr), write, 2);
};

/** Makes a text of the type of each code block that is selected, with its lines. False if there is none, or more than code. */
export const codeToBlocks = (tr: Transaction, type: NodeType, attrs: Attrs | undefined, isTried: boolean): boolean => {
  const blocks = selectedCode(tr);
  if (!blocks.length || !type.inlineContent || type.spec.code) return false;
  if (!isTried) replaceCode(tr, blocks, (text) => [type.create(attrs, readBrokenLines(type.schema, text))], 1);
  return true;
};
