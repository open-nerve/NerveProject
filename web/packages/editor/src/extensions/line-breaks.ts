/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { Extension, extensions, getExtensionField, getNodeType } from "@tiptap/core";
import type { RawCommands } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
// extensions
import { codeToBlocks } from "@/extensions/code/utils/code-to-text";
// helpers
import { hasLineBreak, readBrokenLines, replaceLines } from "@/helpers/replace-lines";

/**
 * Keeps the line breaks of a text outside code <br>s. Code holds them as characters, which stay in the text when a code
 * block turns into a list or a piece of it ends up in a paragraph. Saved like that, they are layout to the next reader
 * of the HTML, and the lines run together.
 */
export const LineBreakExtension = Extension.create({
  name: "lineBreak",

  addCommands() {
    const { setNode } = getExtensionField<() => RawCommands>(extensions.Commands, "addCommands")();
    return {
      // ProseMirror's own takes a step for each line of code, which is seconds for a long one
      setNode: (typeOrName, attributes) => (props) => {
        const { dispatch, state, tr } = props;
        const type = getNodeType(typeOrName, state.schema);
        return codeToBlocks(tr, type, attributes, !dispatch) || setNode(typeOrName, attributes)(props);
      },
    };
  },

  addProseMirrorPlugins: () => [
    new Plugin({
      key: new PluginKey("lineBreak"),
      // part of the step that brought the characters in, so undo takes back both at once
      appendTransaction: (transactions, _before, { doc, schema, tr }) => {
        if (!transactions.some((transaction) => transaction.docChanged)) return null;
        const places: Parameters<typeof replaceLines>[1] = [];
        doc.descendants(({ text, marks }, pos, parent) => {
          if (!text || parent?.type.spec.code || !hasLineBreak(text)) return;
          places.push({
            from: pos,
            to: pos + text.length,
            start: pos,
            text,
            nodes: readBrokenLines(schema, text, marks),
          });
        });
        return places.length ? replaceLines(tr, places, 1) : null;
      },
    }),
  ],
});
