/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Markdown } from "tiptap-markdown";

const isWritten = (line: string) => line.trim() !== "";

/**
 * Pasted text without the empty lines around it. Where a line was copied, they are the end of it that came along; pasted,
 * each would break a line of the text that it goes into.
 */
export const trimLines = (text: string) => {
  const lines = text.split(/\r\n?|\n/);
  const first = lines.findIndex(isWritten);
  return first < 0 ? lines[0]! : lines.slice(first, lines.findLastIndex(isWritten) + 1).join("\n");
};

/**
 * Reads pasted plain text as Markdown, and only that. As published, tiptap-markdown also sends every string the editor
 * is given (its initial content, setContent, insertContentAt) through markdown-it. The strings this editor is given are
 * HTML, where a blank line in a code block ends CommonMark's HTML block and turns the rest of the document into
 * Markdown. The initial content is a document already when this extension sees it (StoredHTMLExtension comes first by
 * its priority), and one that is no string passes through.
 */
export const MarkdownPasteExtension = Markdown.extend({
  // leaves the editor's own setContent and insertContentAt in place
  addCommands() {
    return {};
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey("markdownPaste"),
        props: {
          // tiptap-markdown puts the white space around a text back around what it reads of it. A plain text is not read:
          // it goes into a code block as it is, or in paragraphs when Shift is held.
          transformPastedText: (text, plain) => (plain ? text : trimLines(text)),
        },
      }),
    ];
  },
});
