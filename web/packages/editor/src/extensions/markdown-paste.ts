/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { Markdown } from "tiptap-markdown";

/**
 * Reads pasted plain text as Markdown, and only that. As published, tiptap-markdown also sends every string the editor
 * is given (its initial content, setContent, insertContentAt) through markdown-it. The strings this editor is given are
 * HTML, where a blank line in a code block ends CommonMark's HTML block and turns the rest of the document into
 * Markdown.
 */
export const MarkdownPasteExtension = Markdown.extend({
  // leaves TipTap's own setContent and insertContentAt in place
  addCommands() {
    return {};
  },
  // The parent builds the parser that pasted text goes through, and then replaces the initial content with its own
  // reading of it. It passes over a content that is no string.
  onBeforeCreate() {
    const { options } = this.editor;
    const { content } = options;
    options.content = null;
    this.parent?.();
    options.content = content;
  },
  // the parent restores the initial content it replaced
  onCreate() {},
});
