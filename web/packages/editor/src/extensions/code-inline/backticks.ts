/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { InputRule } from "@tiptap/core";
import type { Editor } from "@tiptap/core";
import type { MarkType } from "@tiptap/pm/model";
import { Plugin, PluginKey, Selection } from "@tiptap/pm/state";
import type { EditorState } from "@tiptap/pm/state";
import type { CodemarkState } from "prosemirror-codemark";
import { rulesByPosition, textByPosition } from "../input-rules";
import { isInCode } from "./in-code";

/**
 * Makes code of the text in a range that begins and ends with a backtick, apart from the one that is typed now: that is
 * not in the document yet. The text stays as it is, but what is typed between backticks is code only: an address that
 * became a link meanwhile is none in it. The marks that both backticks are typed in are those the code is typed in.
 */
const codeBetween = ({ doc, selection, storedMarks, tr }: EditorState, type: MarkType, from: number, to: number) => {
  const typedIn = storedMarks ?? selection.$from.marks();
  // Not in code, around it, or beside it, which would make the two one.
  if (!selection.empty || type.isInSet(typedIn) || isInCode(doc, from - 1, to)) return null;
  const isBacktick = (pos: number) => doc.textBetween(pos, pos + 1) === "`";
  const start = isBacktick(from) ? from + 1 : from;
  const end = isBacktick(to - 1) ? to - 1 : to;
  const marks = doc.nodeAt(from < start ? from : end)!.marks.filter((mark) => mark.isInSet(typedIn));
  const inCode = type.create().addToSet(marks);
  tr.delete(end, to).removeMark(start, end);
  for (const mark of inCode) tr.addMark(start, end, mark);
  // The caret stays where it was: behind the code, or at its start and in it.
  tr.delete(from, start).setStoredMarks(selection.from === from ? inCode : marks);
};

/** A backtick typed at either end of a text that has one at the other. Only text and line breaks can be code this way. */
export const backtickRules = (editor: Editor, type: MarkType) =>
  rulesByPosition(editor, [
    new InputRule({
      find: /`[^`\uFFFC]+`$/,
      handler: ({ state, range }) => codeBetween(state, type, range.from, range.to),
    }),
    new InputRule({
      find: /`$/,
      handler: ({ state, range }) => {
        const { parent, parentOffset, pos } = state.selection.$from;
        const behind = /^[^`\uFFFC]+`/.exec(textByPosition(parent, parentOffset, parent.content.size));
        // an input method has put it in the document when the rules come to it
        if (!behind || range.from !== pos) return null;
        const to = pos + behind[0].length;
        return isInCode(state.doc, to, to + 1) ? null : codeBetween(state, type, pos, to);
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

/**
 * The plugin of prosemirror-codemark that draws the caret at the ends of code, without its own answer to a backtick over a
 * selection. It would come first, and in a code block take the key for nothing.
 */
export const withoutBackticks = ({ spec }: Plugin<CodemarkState>): Plugin<CodemarkState> =>
  new Plugin({
    ...spec,
    props: {
      ...spec.props,
      handleKeyDown(view, event) {
        return event.key !== "`" && spec.props!.handleKeyDown!.call(this, view, event);
      },
    },
  });
