/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { Mark } from "@tiptap/core";
// constants
import { CORE_EXTENSIONS } from "@/constants/extension";
// extensions
import { stringAttribute } from "@/extensions/string-attribute";

// The inline elements that the server keeps (editorPolicy in the issue module's content adapter) and that no other mark or
// node reads. It keeps a few more, which are nothing in a text: label belongs to the checkbox of a task, map holds only
// areas, and area and wbr hold nothing.
const TAGS = "abbr,acronym,bdi,bdo,cite,data,dfn,ins,kbd,mark,q,rp,rt,rtc,ruby,samp,small,sub,sup,time,tt,var";

/** Whether a value is the name of one of them. No other is made an element. */
export const isInlineTag = (value: unknown): boolean => (TAGS.split(",") as unknown[]).includes(value);

/** How many are kept around one text at most. Without a limit, a body of ordinary length could take minutes to open. */
const MAX_LEVELS = 8;

/**
 * A third of small and tt around one text, which is not kept. The server counts these two among the elements that it
 * keeps eight of around a text (maxFormatting in the issue module's content adapter), and the editor's own are six.
 */
const THIRD_SMALL = ":is(small, tt) :is(small, tt) :is(small, tt)";

/** How many of these elements an element is in. */
const levelOf = (element: HTMLElement): number => {
  let level = 0;
  for (let around = element.parentElement; around && level < MAX_LEVELS; around = around.parentElement)
    if (around.matches(TAGS)) level++;
  return level;
};

/** How many of its name are right before an element, up to a hundred: a long row is not read again at each of them. */
const placeOf = (element: HTMLElement): number => {
  let place = 0;
  let before = element.previousSibling;
  while (before?.nodeName === element.nodeName && place < 100) {
    place++;
    before = before.previousSibling;
  }
  return place;
};

/**
 * Superscripts, keys, highlights and other inline elements that a text may come with, and that the editor has no button
 * for. They are kept as they are, with their title, and end where their text does: there would be no way out of one.
 */
export const InlineTagExtension = Mark.create({
  name: CORE_EXTENSIONS.INLINE_TAG,

  // Around every style but a link: in pieces, a quotation has quotation marks around each, and a ruby loses its base.
  priority: 200,

  // one in another
  excludes: "",

  inclusive: false,

  keepOnSplit: false,

  addAttributes() {
    return {
      tag: { rendered: false, parseHTML: (element) => element.localName },
      title: stringAttribute("title"),
      // tell one from an equal one around it and from one right before it: ProseMirror would make one of the two
      level: { default: 0, rendered: false, parseHTML: levelOf },
      place: { default: 0, rendered: false, parseHTML: placeOf },
    };
  },

  parseHTML() {
    return [
      {
        tag: TAGS,
        getAttrs: (element) => !element.matches(THIRD_SMALL) && levelOf(element) < MAX_LEVELS && null,
      },
    ];
  },

  renderHTML({ mark, HTMLAttributes }) {
    return [isInlineTag(mark.attrs.tag) ? mark.attrs.tag : "span", HTMLAttributes, 0];
  },
});
