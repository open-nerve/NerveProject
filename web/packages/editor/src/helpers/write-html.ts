/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { DOMSerializer } from "@tiptap/pm/model";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";

let noPage: Document | undefined;

/**
 * An editor's document as HTML, to the letter as TipTap's getHTML writes it. That one makes the elements as the page's,
 * and a browser asks for the image of the page's <img> as it gets its address: Safari there and then, before the element
 * can be moved to another document.
 */
export const writeHTML = (doc: ProseMirrorNode): string => {
  noPage ??= document.implementation.createHTMLDocument();
  const container = noPage.createElement("div");
  DOMSerializer.fromSchema(doc.type.schema).serializeFragment(doc.content, { document: noPage }, container);
  return container.innerHTML;
};
