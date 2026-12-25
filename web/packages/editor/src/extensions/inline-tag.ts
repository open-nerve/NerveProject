/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { Mark } from "@tiptap/core";
// constants
import { CORE_EXTENSIONS } from "@/constants/extension";
// extensions
import { stringAttribute } from "@/extensions/string-attribute";

// The inline elements that the server keeps (editorPolicy in the issue module's content adapter) and that no other mark or
// node reads. It keeps a few more, of which only the text is left here: label belongs to the checkbox of a task, map holds
// only areas, area and wbr hold nothing, and behind the second ruby of a line (ruby, rp, rt, rtc), a Backspace in Chromium
// deletes the whole line.
const TAGS = "abbr,acronym,bdi,bdo,cite,data,dfn,ins,kbd,mark,q,samp,small,sub,sup,time,tt,var";

/** Whether a value is the name of one of them. No other is made an element. */
export const isInlineTag = (value: unknown): boolean => (TAGS.split(",") as unknown[]).includes(value);

/** How many are kept around one text at most. Without a limit, a body of ordinary length could take minutes to open. */
const MAX_LEVELS = 8;

/**
 * A third of small and tt around one text, which is not kept. The server counts these two among the elements that it
 * keeps eight of around a text (maxFormatting in the issue module's content adapter), and the editor's own are six.
 */
const THIRD_SMALL = ":is(small, tt) :is(small, tt) :is(small, tt)";

/** Those of these elements that an element is in, up to as many as are kept. */
const tagsAround = (element: HTMLElement): HTMLElement[] => {
  const tags: HTMLElement[] = [];
  for (let around = element.parentElement; around && tags.length < MAX_LEVELS; around = around.parentElement)
    if (around.matches(TAGS)) tags.push(around);
  return tags;
};

/**
 * How many of those that are kept an element is in. An attribute can depend on nothing else around the element: while text
 * is composed in it, ProseMirror reads it once more from the page, which has only those that are kept, and has not next to
 * it what the document has there.
 */
const levelOf = (element: HTMLElement): number =>
  tagsAround(element).filter((around) => !around.matches(THIRD_SMALL)).length;

/**
 * Superscripts, keys, highlights and other inline elements that a text may come with, and that the editor has no button
 * for. They are kept as they are, with their title, and end where their text does: there would be no way out of one.
 */
export const InlineTagExtension = Mark.create({
  name: CORE_EXTENSIONS.INLINE_TAG,

  // around every style but a link: in pieces, a quotation has quotation marks around each
  priority: 200,

  // one in another
  excludes: "",

  inclusive: false,

  keepOnSplit: false,

  addAttributes() {
    return {
      tag: { rendered: false, parseHTML: (element) => element.localName },
      title: stringAttribute("title"),
      // tells one from an equal one around it: ProseMirror would make one of the two
      level: { default: 0, rendered: false, parseHTML: levelOf },
    };
  },

  parseHTML() {
    return [
      {
        tag: TAGS,
        getAttrs: (element) => !element.matches(THIRD_SMALL) && tagsAround(element).length < MAX_LEVELS && null,
      },
    ];
  },

  renderHTML({ mark, HTMLAttributes }) {
    return [isInlineTag(mark.attrs.tag) ? mark.attrs.tag : "span", HTMLAttributes, 0];
  },
});
