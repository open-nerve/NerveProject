/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { isiOS, isMacOS } from "@tiptap/core";
import type { Editor } from "@tiptap/core";
import type { Node, ResolvedPos } from "@tiptap/pm/model";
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

/** The caret, where it is in a text and nothing is selected. */
export const caretOf = ({ state: { selection } }: Editor) =>
  selection instanceof TextSelection ? selection.$cursor : null;

/**
 * What is right above the block at `pos`, or right below it: the near end of the next text there, or what is no text there
 * (an image, a table), selected. Null where the document ends, or a table's cell.
 */
export const selectionBeside = (doc: Node, pos: number, side: "above" | "below") => {
  const isAbove = side === "above";
  const nextTo = ($at: ResolvedPos) => (isAbove ? $at.nodeBefore : $at.nodeAfter);
  let $pos = doc.resolve(pos);
  while (!nextTo($pos) && $pos.depth > 0 && !$pos.parent.type.spec.isolating)
    $pos = doc.resolve(isAbove ? $pos.before() : $pos.after());
  let beside = nextTo($pos);
  let edge = $pos.pos;
  while (beside?.firstChild && !beside.isTextblock && !beside.type.spec.isolating) {
    beside = isAbove ? beside.lastChild : beside.firstChild;
    edge += isAbove ? -1 : 1;
  }
  if (!beside) return null;
  if (beside.isTextblock) return TextSelection.create(doc, isAbove ? edge - 1 : edge + 1);
  return NodeSelection.create(doc, isAbove ? edge - beside.nodeSize : edge);
};
