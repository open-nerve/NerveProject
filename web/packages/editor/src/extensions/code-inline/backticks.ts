/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { InputRule } from "@tiptap/core";
import type { Editor } from "@tiptap/core";
import type { MarkType } from "@tiptap/pm/model";
import { Plugin, PluginKey, Selection } from "@tiptap/pm/state";
import type { EditorState } from "@tiptap/pm/state";
import { rulesByPosition, textByPosition } from "../input-rules";
import { isInCode } from "./in-code";

/** The marks that a backtick is typed in, and null where it makes no code: next to code, too, which would become one. */
const typedIn = ({ doc, selection, storedMarks }: EditorState, type: MarkType, from: number, to: number) => {
  const marks = storedMarks ?? selection.$from.marks();
  return selection.empty && !type.isInSet(marks) && !isInCode(doc, from, to) ? marks : null;
};

/** A backtick typed at either end of a text that has one at the other. Only text and line breaks can be code this way. */
export const backtickRules = (editor: Editor, type: MarkType) =>
  rulesByPosition(editor, [
    // The closing one. What is typed between backticks is code only: an address that became a link meanwhile is none in it.
    // The marks that both backticks are typed in are those the code is typed in.
    new InputRule({
      find: /`[^`\uFFFC]+`$/,
      handler: ({ state, range: { from, to } }) => {
        const { doc, tr } = state;
        const marks = typedIn(state, type, from - 1, to)?.filter((mark) => mark.isInSet(doc.nodeAt(from)!.marks));
        if (!marks) return null;
        const start = from + 1;
        // it is in the document only if an input method has put it there
        const end = doc.textBetween(to - 1, to) === "`" ? to - 1 : to;
        tr.delete(end, to).removeMark(start, end);
        for (const mark of type.create().addToSet(marks)) tr.addMark(start, end, mark);
        tr.delete(from, start).setStoredMarks(marks);
        return undefined;
      },
    }),
    // The opening one, before a text that is there already. As with a selection, that becomes code besides what it is, such
    // as a link or bold. The caret is at its start, and in it.
    new InputRule({
      find: /`$/,
      handler: ({ state, range }) => {
        const { parent, parentOffset, pos } = state.selection.$from;
        const behind = /^[^`\uFFFC]+`/.exec(textByPosition(parent, parentOffset, parent.content.size));
        // an input method has put it in the document when the rules come to it
        if (!behind || range.from !== pos) return null;
        const to = pos + behind[0].length;
        const marks = typedIn(state, type, pos - 1, to + 1);
        if (!marks) return null;
        const code = type.create();
        state.tr
          .delete(to - 1, to)
          .addMark(pos, to - 1, code)
          .setStoredMarks(code.addToSet(marks));
        return undefined;
      },
    }),
  ]);

/** A backtick typed over a selection, which makes code of what is selected. */
export const backtickOverSelection = (type: MarkType) =>
  new Plugin({
    key: new PluginKey("backtickOverSelection"),
    props: {
      handleTextInput: ({ composing, dispatch, state }, from, to, text) => {
        const { doc, selection, tr } = state;
        if (text !== "`" || composing || selection.empty || isInCode(doc, from, to)) return false;
        for (const { $from, $to } of selection.ranges) tr.addMark($from.pos, $to.pos, type.create());
        // there is none in a code block
        if (!tr.docChanged) return false;
        dispatch(tr.setSelection(Selection.near(tr.doc.resolve(to), -1)).removeStoredMark(type));
        return true;
      },
    },
  });
