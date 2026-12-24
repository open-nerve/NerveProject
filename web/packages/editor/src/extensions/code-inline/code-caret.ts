/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Mark, MarkType } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";

/**
 * The caret at the ends of inline code, where prosemirror-codemark draws one of its own that shows whether it is in the
 * code or beside it: what goes wrong there with the caret of the browser, and with the code's other marks.
 */
export const codeCaret = (type: MarkType) => {
  const isCode = (marks: readonly Mark[] | null | undefined) => !!marks && !!type.isInSet(marks);
  return new Plugin({
    key: new PluginKey("codeCaret"),
    // What closes another mark, as the last ** of **`x`**, is typed after the code, not in it. The mark's input rule
    // takes it out, which leaves the caret at the end of the code, where the next character would be code.
    appendTransaction: (transactions, _before, { plugins, selection, storedMarks, tr }) => {
      const byRule = plugins.some(
        (plugin) => plugin.spec.isInputRules && transactions.some((transaction) => transaction.getMeta(plugin))
      );
      return byRule && isCode(storedMarks) && isCode(selection.$head.nodeBefore?.marks)
        ? tr.removeStoredMark(type)
        : null;
    },
    props: {
      // Before a text, the drawn caret stands in all the marks of that text, and the browser moves or deletes no further
      // than over it. ProseMirror takes the browser's own caret past what is drawn, but looks for it in the first of
      // those marks only: it gets there from the inside.
      handleKeyDown: (view, { key }) => {
        if (key !== "ArrowRight" && key !== "Delete") return false;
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
          if (empty && !storedMarks && !isCode($head.nodeBefore?.marks) && isCode($head.nodeAfter?.marks)) {
            view.dispatch(tr.setStoredMarks($head.marks()));
          }
          return false;
        },
      },
    },
  });
};
