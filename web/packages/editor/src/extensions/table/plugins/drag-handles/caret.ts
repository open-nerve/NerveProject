/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Editor } from "@tiptap/core";
import { Plugin, PluginKey, Selection } from "@tiptap/pm/state";
import type { SelectionBookmark } from "@tiptap/pm/state";
// extensions
import { isOnControl, startVisit } from "@/extensions/block-controls";
import { findTable, isCellSelection } from "@/extensions/table/table/utilities/helpers";

const KEY = new PluginKey<SelectionBookmark>("tableCaret");

/** Knows the last selection that was none of cells. A press of the mouse on a handle selects a row or a column instead. */
export const TableCaretPlugin = () =>
  new Plugin<SelectionBookmark>({
    key: KEY,
    state: {
      init: (_config, { selection }) => selection.getBookmark(),
      apply: (tr, caret, _before, { selection }) =>
        isCellSelection(selection) ? caret.map(tr.mapping) : selection.getBookmark(),
    },
  });

/**
 * What the menu of a handle does to its row or column ends with the caret where it was or, if the user had none in the
 * table, in the first cell of those selected. While they are, the next letter empties all of them.
 */
export const endWithCaret = ({ state, view }: Editor, handle: HTMLElement, hadCaret: boolean) => {
  const { doc, selection } = state;
  // the keys come from the text, and know what they go back to
  if (!isCellSelection(selection) || isOnControl(state)) return;
  const caret = hadCaret ? KEY.getState(state)?.resolve(doc) : undefined;
  const isInTable = caret && findTable(caret)?.pos === findTable(selection)?.pos;
  startVisit(view, handle, isInTable ? caret : Selection.near(doc.resolve(selection.$anchorCell.pos + 1)));
};
