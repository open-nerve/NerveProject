/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { Extension } from "@tiptap/core";
import { DOMParser } from "@tiptap/pm/model";
import type { NodeType, ParseOptions } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
// constants
import { CORE_EXTENSIONS } from "@/constants/extension";
// helpers
import { beginItems } from "@/helpers/list-items";

/** An image that does not come along goes with the item that held nothing else (imagePaste): a paragraph would keep it. */
export const isPastedImage = ({ name }: NodeType) =>
  name === CORE_EXTENSIONS.IMAGE || name === CORE_EXTENSIONS.CUSTOM_IMAGE;

/** What ProseMirror copied says where it was cut: there, an item begins with what was behind its paragraph. */
const isFromProseMirror = (dom: globalThis.Node) =>
  dom instanceof Element && !!(dom.closest("[data-pm-slice]") ?? dom.querySelector("[data-pm-slice]"));

/** Reads the clipboard as ProseMirror does, once each item of a list that other programs wrote begins with a paragraph. */
class ClipboardParser extends DOMParser {
  override parseSlice(dom: globalThis.Node, options?: ParseOptions) {
    if (dom instanceof Element && !isFromProseMirror(dom)) beginItems(dom, this.schema, isPastedImage);
    return super.parseSlice(dom, options);
  }
}

export const PastedItemsExtension = Extension.create({
  name: "pastedItems",

  addProseMirrorPlugins() {
    const { schema } = this.editor;
    const clipboardParser = new ClipboardParser(schema, DOMParser.fromSchema(schema).rules);
    return [new Plugin({ key: new PluginKey("pastedItems"), props: { clipboardParser } })];
  },
});
