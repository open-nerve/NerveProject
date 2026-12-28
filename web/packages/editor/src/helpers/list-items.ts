/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { NodeType, Schema } from "@tiptap/pm/model";
// extensions
import { startsWithImage } from "@/extensions/image/extension-config";

/** The elements that are read as nodes of such types. */
export const elementsOf = (schema: Schema, kind: (type: NodeType) => boolean): string =>
  Object.values(schema.nodes)
    .filter(kind)
    .flatMap((type) => type.spec.parseDOM ?? [])
    .flatMap((rule) => rule.tag ?? [])
    .join(",");

/** The first thing that a list item shows, if it is an element: a paragraph around an image is none. */
const firstOf = (item: Element, shown: string): Element | undefined => {
  const nodes = item.ownerDocument.createTreeWalker(item, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let node = nodes.nextNode(); node; node = nodes.nextNode()) {
    if (!(node instanceof Element)) {
      if (node.textContent?.trim()) return undefined;
    } else if (node.matches(shown) && !(node.matches("p") && startsWithImage(node))) return node;
  }
  return undefined;
};

/**
 * Gives each list item that begins with another block the paragraph it lacks. The parser would end the list at that block.
 * An item that `isLeft` picks, by what it begins with, stays as it is.
 */
export const beginItems = (
  root: ParentNode,
  schema: Schema,
  isLeft: (item: Element, first: Element) => boolean = () => false
) => {
  const blocks = elementsOf(schema, (type) => type.isInGroup("block") && type.name !== "paragraph");
  const shown = `p,${elementsOf(schema, (type) => type.isInline || type.isInGroup("block"))}`;
  for (const item of root.querySelectorAll("li")) {
    const first = firstOf(item, shown);
    if (first?.matches(blocks) && !first.matches("p") && !isLeft(item, first))
      item.prepend(item.ownerDocument.createElement("p"));
  }
};
