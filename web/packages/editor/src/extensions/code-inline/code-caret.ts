/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { keymap } from "@tiptap/pm/keymap";
import type { MarkType, Node } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";

/** The right arrow and Delete, which on a Mac are Ctrl+F and Ctrl+D too. */
const goesForward = ({ key, ctrlKey }: KeyboardEvent) =>
  key === "ArrowRight" || key === "Delete" || (ctrlKey && (key === "f" || key === "d"));

/**
 * What the browser takes out with one press of Backspace: an emoji with all that it is joined from, a character with its
 * variation selector, and otherwise one code point, such as an accent without its letter.
 */
const lastCharacter = (text: string) => {
  const { segment } = new Intl.Segmenter().segment(text).containing(text.length - 1)!;
  return /[\p{ExtPict}\p{RI}\p{VS}\u20E3]/u.test(segment) ? segment : [...segment].at(-1)!;
};

/**
 * Backspace in inline code. At its end prosemirror-codemark deletes by itself, always one UTF-16 unit, which would leave
 * a part of a longer character. This goes before that plugin.
 */
export const codeBackspace = (type: MarkType) =>
  keymap({
    Backspace: ({ selection: { $from, empty }, tr }, dispatch) => {
      const before = $from.nodeBefore;
      if (!empty || !before?.isText || !type.isInSet(before.marks)) return false;
      const { length } = lastCharacter(before.text!);
      if (length === 1) return false;
      dispatch?.(tr.delete($from.pos - length, $from.pos));
      return true;
    },
  });

/**
 * The caret at the ends of inline code, where prosemirror-codemark draws one of its own that shows whether it is in the
 * code or beside it: what the browser would do wrong from there.
 */
export const codeCaret = (type: MarkType) => {
  const isCode = (node: Node | null) => !!node && !!type.isInSet(node.marks);
  return new Plugin({
    key: new PluginKey("codeCaret"),
    props: {
      // Before a text, the drawn caret stands in all the marks of that text, and the browser moves or deletes no further
      // than over it. ProseMirror takes the browser's own caret past what is drawn, but looks for it in the first of
      // those marks only: it gets there from the inside.
      handleKeyDown: (view, event) => {
        if (!goesForward(event)) return false;
        const { node, offset } = view.domAtPos(view.state.selection.head, 1);
        const next = node.childNodes[offset];
        if (next instanceof Element && next.matches(".fake-cursor")) {
          view.dom.ownerDocument.getSelection()?.collapse(node, offset);
        }
        return false;
      },
      handleDOMEvents: {
        // Right before code, an input method would compose in the text in front of the drawn caret and start again each
        // time that is redrawn, which leaves what it had so far. Where marks are stored, ProseMirror sets off a text of
        // its own for it.
        compositionstart: (view) => {
          const { selection, storedMarks, tr } = view.state;
          const { $head, empty } = selection;
          if (empty && !storedMarks && !isCode($head.nodeBefore) && isCode($head.nodeAfter)) {
            view.dispatch(tr.setStoredMarks($head.marks()));
          }
          return false;
        },
      },
    },
  });
};
