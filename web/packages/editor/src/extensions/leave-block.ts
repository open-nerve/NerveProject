/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { Extension } from "@tiptap/core";
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
// constants
import { CORE_EXTENSIONS } from "@/constants/extension";

const BLOCKS = new Set<string>([CORE_EXTENSIONS.CALLOUT, CORE_EXTENSIONS.TABLE, CORE_EXTENSIONS.CUSTOM_IMAGE]);

/**
 * Where the arrow leads out of such a block: of the one that is selected, or else of the outermost around the caret. Null if
 * there is none, or another line of it is further on.
 */
const wayOut = (view: EditorView, isUp: boolean) => {
  const { selection } = view.state;
  const $side = isUp ? selection.$from : selection.$to;
  if (selection instanceof NodeSelection) {
    if (BLOCKS.has(selection.node.type.name)) return $side.pos;
  } else if (!(selection instanceof TextSelection) || !selection.empty) return null;

  const isInText = $side.parent.inlineContent;
  const innermost = isInText ? $side.depth - 1 : $side.depth;
  let outermost = 1;
  while (outermost <= innermost && !BLOCKS.has($side.node(outermost).type.name)) outermost++;
  if (outermost > innermost) return null;
  for (let depth = outermost; depth <= innermost; depth++) {
    const { childCount, type } = $side.node(depth);
    // the cells of a row are beside each other
    if (type.spec.tableRole === "row") continue;
    if (isUp ? $side.index(depth) > 0 : $side.indexAfter(depth) < childCount) return null;
  }
  if (isInText && !view.endOfTextblock(isUp ? "up" : "down")) return null;
  return isUp ? $side.before(outermost) : $side.after(outermost);
};

/**
 * The up and down arrows out of a callout, a table or an image that has nothing beyond it: they add a paragraph there, as
 * the caret could not get out otherwise. Up, at the start of the document. Down, also at the end of a quote or a list item,
 * to go on in that. Wherever something is beyond, ProseMirror and the browser find the next line.
 */
export const LeaveBlockExtension = Extension.create({
  name: "leaveBlock",

  addKeyboardShortcuts() {
    const leave = (isUp: boolean) => () => {
      const { schema, state, view } = this.editor;
      const { doc, tr } = state;
      const at = wayOut(view, isUp);
      if (at === null || (isUp ? at > 0 : doc.resolve(at).nodeAfter)) return false;
      tr.insert(at, schema.nodes[CORE_EXTENSIONS.PARAGRAPH].create());
      view.dispatch(tr.setSelection(TextSelection.create(tr.doc, at + 1)).scrollIntoView());
      return true;
    };
    return { ArrowUp: leave(true), ArrowDown: leave(false) };
  },
});
