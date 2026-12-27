/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { DOMSerializer } from "@tiptap/pm/model";
import type { DOMOutputSpec, Node as ProseMirrorNode } from "@tiptap/pm/model";

let noPage: Document | undefined;

/**
 * An editor's document in an element of no page, a node of a type in `views` drawn as that says. TipTap's getHTML makes
 * the elements as the page's, and a browser asks for the image of the page's <img> as it gets its address: Safari there
 * and then, before the element can be moved to another document.
 */
export const writeElement = (
  doc: ProseMirrorNode,
  views: Record<string, (node: ProseMirrorNode) => DOMOutputSpec> = {}
): HTMLElement => {
  noPage ??= document.implementation.createHTMLDocument();
  const container = noPage.createElement("div");
  const { schema } = doc.type;
  new DOMSerializer(
    { ...DOMSerializer.nodesFromSchema(schema), ...views },
    DOMSerializer.marksFromSchema(schema)
  ).serializeFragment(doc.content, { document: noPage }, container);
  return container;
};

/** An editor's document as HTML, to the letter as TipTap's getHTML writes it. */
export const writeHTML = (doc: ProseMirrorNode): string => writeElement(doc).innerHTML;
