/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { Extension } from "@tiptap/core";
import { GapCursor } from "@tiptap/pm/gapcursor";
import type { ResolvedPos } from "@tiptap/pm/model";
import { NodeSelection, Plugin, PluginKey, Selection, TextSelection } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
// constants
import { CORE_EXTENSIONS } from "@/constants/extension";
// helpers
import { backspaceKeys, deleteKeys, selectionBeside } from "@/helpers/delete-keys";

const BLOCKS = new Set<string>([CORE_EXTENSIONS.CALLOUT, CORE_EXTENSIONS.TABLE, CORE_EXTENSIONS.CUSTOM_IMAGE]);

/** Whether nothing is beyond a place: the document starts there; or it, or the block that the place is in, ends there. */
const isFirst = ($pos: ResolvedPos) => !Selection.findFrom($pos, -1);
const isLast = ($pos: ResolvedPos) => !$pos.nodeAfter;

/**
 * Where the arrow leads out of such a block: of the one that is selected, or else of the outermost around the caret, and
 * before that of the code that the caret is in, unless a table's cell ends with it. Nowhere as long as another line of the
 * block is further on.
 */
function* waysOut(view: EditorView, isUp: boolean): Generator<number> {
  const { selection } = view.state;
  const $side = isUp ? selection.$from : selection.$to;
  if (selection instanceof NodeSelection) {
    if (BLOCKS.has(selection.node.type.name)) return yield $side.pos;
  } else if (!(selection instanceof GapCursor || (selection instanceof TextSelection && selection.empty))) return;

  const beside = (depth: number) => (isUp ? $side.before(depth) : $side.after(depth));
  const { inlineContent: isInText, type } = $side.parent;
  if (isInText && !view.endOfTextblock(isUp ? "up" : "down")) return;
  if (type.spec.code && !$side.node(-1).type.spec.tableRole) yield beside($side.depth);
  const innermost = isInText ? $side.depth - 1 : $side.depth;
  let outermost = 1;
  while (outermost <= innermost && !BLOCKS.has($side.node(outermost).type.name)) outermost++;
  if (outermost > innermost) return;
  for (let depth = outermost; depth <= innermost; depth++) {
    const { childCount, type: around } = $side.node(depth);
    // the cells of a row are beside each other
    if (around.spec.tableRole === "row") continue;
    if (isUp ? $side.index(depth) > 0 : $side.indexAfter(depth) < childCount) return;
  }
  yield beside(outermost);
}

/**
 * The up and down arrows out of a callout, a table, an image or code that has nothing beyond it. They put the caret in the
 * gap there, as ProseMirror does beside a rule: what is typed in it is a paragraph, and until then nothing has changed. Up,
 * at the start of the document. Down, also at the end of a quote or a list item, to go on in that. Wherever something is
 * beyond, ProseMirror and the browser find the next line.
 */
export const LeaveBlockExtension = Extension.create({
  name: "leaveBlock",

  addKeyboardShortcuts() {
    const leave = (isUp: boolean) => () => {
      const { state, view } = this.editor;
      const $gap = [...waysOut(view, isUp)].map((at) => state.doc.resolve(at)).find(isUp ? isFirst : isLast);
      if (!$gap) return false;
      view.dispatch(state.tr.setSelection(new GapCursor($gap)).scrollIntoView());
      return true;
    };
    // ProseMirror would select the block beside the gap, for the next press to delete with its text.
    const goTo = (side: "above" | "below") => () => {
      const { state, view } = this.editor;
      if (!(state.selection instanceof GapCursor)) return false;
      const beside = selectionBeside(state.doc, state.selection.head, side);
      if (beside) view.dispatch(state.tr.setSelection(beside).scrollIntoView());
      return true;
    };
    return {
      ArrowUp: leave(true),
      ArrowDown: leave(false),
      ...backspaceKeys(goTo("above")),
      ...deleteKeys(goTo("below")),
    };
  },

  addProseMirrorPlugins: () => [
    new Plugin({
      key: new PluginKey("leaveBlock"),
      props: {
        // Beside a callout or code, ProseMirror would take the caret into their text as soon as it hears where it is.
        createSelectionBetween: ({ state: { selection } }, $anchor, $head) =>
          selection instanceof GapCursor && $anchor.pos === $head.pos && $head.pos === selection.head
            ? selection
            : null,
      },
      view: () => ({
        // To ProseMirror, the end of the text that the caret comes from is the same place, and it leaves the browser's
        // caret there: a text that is composed would go on in the block.
        update: (view) => {
          const { selection } = view.state;
          if (!(selection instanceof GapCursor) || !view.hasFocus()) return;
          const { node, offset } = view.domAtPos(selection.head);
          const shown = document.getSelection();
          if (shown && (shown.anchorNode !== node || shown.anchorOffset !== offset)) shown.collapse(node, offset);
        },
      }),
    }),
  ],
});
