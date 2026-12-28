/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { isiOS, isMacOS } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { NodeSelection, TextSelection } from "@tiptap/pm/state";

type Handler = () => boolean;

// Every name that tiptap's own keymap has for the two keys. What it does under one that an extension leaves out is to
// select what it could not join, for the next press to delete.

export const backspaceKeys = (handler: Handler): Record<string, Handler> => ({
  Backspace: handler,
  "Mod-Backspace": handler,
  "Shift-Backspace": handler,
  ...((isMacOS() || isiOS()) && { "Ctrl-h": handler, "Alt-Backspace": handler }),
});

export const deleteKeys = (handler: Handler): Record<string, Handler> => ({
  Delete: handler,
  "Mod-Delete": handler,
  ...((isMacOS() || isiOS()) && {
    "Ctrl-d": handler,
    "Ctrl-Alt-Backspace": handler,
    "Alt-Delete": handler,
    "Alt-d": handler,
  }),
});

/**
 * Where a Backspace that joins nothing goes from the block at `pos`: the end of the last text above it, or what is no text
 * there (an image, a table), selected. Null at the top of the document and of a table's cell.
 */
export const selectionAbove = (doc: Node, pos: number) => {
  let $pos = doc.resolve(pos);
  while (!$pos.nodeBefore && $pos.depth > 0 && !$pos.parent.type.spec.isolating) $pos = doc.resolve($pos.before());
  let above = $pos.nodeBefore;
  let end = $pos.pos;
  while (above?.lastChild && !above.isTextblock && !above.type.spec.isolating) {
    above = above.lastChild;
    end--;
  }
  if (!above) return null;
  return above.isTextblock ? TextSelection.create(doc, end - 1) : NodeSelection.create(doc, end - above.nodeSize);
};
