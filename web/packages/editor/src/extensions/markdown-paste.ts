/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { Markdown } from "tiptap-markdown";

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
});
