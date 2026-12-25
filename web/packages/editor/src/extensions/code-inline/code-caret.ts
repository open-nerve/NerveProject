/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { keymap } from "@tiptap/pm/keymap";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import type { CodemarkState } from "prosemirror-codemark";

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
 * Backspace where prosemirror-codemark deletes by itself, at the end of code and right before it. It always takes one
 * UTF-16 unit, which would leave a part of a longer character. This goes before its plugin and takes the character, as
 * ProseMirror does when the browser deletes one: what is typed next has the marks that it had.
 */
export const codeBackspace = (codemark: Plugin<CodemarkState>) =>
  keymap({
    Backspace: (state, dispatch) => {
      const { $from } = state.selection;
      const text = $from.nodeBefore?.text;
      if (!text || codemark.getState(state)?.side !== -1) return false;
      const { length } = lastCharacter(text);
      if (length === 1) return false;
      const $start = state.doc.resolve($from.pos - length);
      dispatch?.(state.tr.delete($start.pos, $from.pos).ensureMarks($start.marksAcross($from)!));
      return true;
    },
  });

/**
 * The plugin of prosemirror-codemark, which draws a caret of its own at the ends of inline code to show whether it is in
 * the code or beside it, without two things that it does:
 *
 * - It answers a backtick over a selection. It would do so before our rule, and in a code block take the key for nothing.
 * - It draws the caret while an input method composes. The browser's own caret stands behind the drawn one. What is
 *   composed there would be a text of its own, around which the code is drawn anew: the input method would start again
 *   with each letter, and leave those that it had so far.
 */
export const drawnCaret = ({ spec }: Plugin<CodemarkState>): Plugin<CodemarkState> => {
  const { attributes, decorations, handleKeyDown, ...props } = spec.props!;
  let isComposing = false;
  return new Plugin({
    ...spec,
    props: {
      ...props,
      attributes(state) {
        return !isComposing && typeof attributes === "function" ? attributes.call(this, state) : {};
      },
      decorations(state) {
        return isComposing ? null : decorations!.call(this, state);
      },
      handleKeyDown(view, event) {
        return event.key !== "`" && handleKeyDown!.call(this, view, event);
      },
      handleDOMEvents: {
        compositionstart(view) {
          isComposing = true;
          if (this.getState(view.state)?.active) view.updateState(view.state);
          return false;
        },
        compositionend() {
          isComposing = false;
          return false;
        },
      },
    },
  });
};

/** What the browser would do wrong from the caret at the start of inline code, where one is drawn. */
export const codeCaret = () =>
  new Plugin({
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
    },
  });
