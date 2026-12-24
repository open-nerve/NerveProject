/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";

/**
 * Keeps the line breaks of a text outside code <br>s. Code holds them as characters, which stay in the text when a code
 * block turns into a list or a piece of it ends up in a paragraph. Saved like that, they are layout to the next reader
 * of the HTML, and the lines run together.
 */
export const LineBreakExtension = Extension.create({
  name: "lineBreak",

  addProseMirrorPlugins() {
    const { hardBreak } = this.editor.schema.nodes;
    return [
      new Plugin({
        key: new PluginKey("lineBreak"),
        // part of the step that brought the characters in, so undo takes back both at once
        appendTransaction: (transactions, _before, { doc, tr }) => {
          if (!transactions.some((transaction) => transaction.docChanged)) return null;
          doc.descendants((node, pos, parent) => {
            if (!node.isText || parent?.type.spec.code) return;
            for (const { 0: characters, index } of node.text!.matchAll(/\r\n?|\n/g)) {
              const start = tr.mapping.map(pos + index);
              tr.replaceWith(start, start + characters.length, hardBreak.create());
            }
          });
          return tr.docChanged ? tr : null;
        },
      }),
    ];
  },
});
