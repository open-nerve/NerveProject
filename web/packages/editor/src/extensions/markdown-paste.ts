/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { DOMParser } from "@tiptap/pm/model";
import type { Slice } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Markdown } from "tiptap-markdown";
// helpers
import { beginItems } from "@/helpers/list-items";
// local imports
import { isPastedImage } from "./pasted-items";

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

/** The part of markdown-it's inline state that a rule of its reads and moves on. */
type InlineState = { src: string; pos: number; push: (type: string, tag: string, nesting: number) => unknown };

/**
 * `<br>`, the only way to break a line in a Markdown table's cell. All other tags are text (markdown-it's `html` is off).
 * Where the line ends behind it, that is the same line break.
 */
const lineBreakTag = (state: InlineState, isSilent: boolean) => {
  const tag = /^<\/?br(?:\s[^<>]*)?\/?>(?:[ \t]*\n)?/i.exec(state.src.slice(state.pos));
  if (!tag) return false;
  if (!isSilent) state.push("hardbreak", "br", 0);
  state.pos += tag[0].length;
  return true;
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

  // in place of tiptap-markdown's own, which is off by default
  addProseMirrorPlugins() {
    const { schema, storage } = this.editor;
    storage.markdown.parser.md.inline.ruler.after("autolink", "line_break_tag", lineBreakTag);
    return [
      new Plugin({
        key: new PluginKey("markdownPaste"),
        props: {
          clipboardTextParser: (text, context, plain) => {
            // With Shift held, ProseMirror reads the text itself: each line is a paragraph.
            if (plain) return null as unknown as Slice;
            const template = document.createElement("template");
            template.innerHTML = storage.markdown.parser.parse(trimLines(text), { inline: true });
            // This is no <body>, at the start of which ProseMirror takes white space for layout.
            const { content } = template;
            // markdown-it writes a line break of its own between the text of a list item and a block in it.
            for (const { previousSibling } of content.querySelectorAll("li > *"))
              if (previousSibling?.nodeType === Node.TEXT_NODE)
                previousSibling.nodeValue = previousSibling.nodeValue!.replace(/\n$/, "");
            // The space behind the brackets of a task is no part of its text.
            for (const item of content.querySelectorAll(".task-list-item")) {
              let first: Node = item;
              while (first.firstChild) first = first.firstChild;
              first.nodeValue = first.nodeValue?.replace(/^ /, "") ?? null;
            }
            beginItems(content, schema, isPastedImage);
            return DOMParser.fromSchema(schema).parseSlice(content, { preserveWhitespace: true, context });
          },
        },
      }),
    ];
  },
});
