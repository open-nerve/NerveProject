/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { Editor } from "@tiptap/core";
import { Fragment } from "@tiptap/pm/model";
import type { Node } from "@tiptap/pm/model";
import { NodeSelection, Selection, TextSelection } from "@tiptap/pm/state";
import type { Transaction } from "@tiptap/pm/state";
// constants
import { CORE_EXTENSIONS } from "@/constants/extension";

const LISTS = new Set<string>([CORE_EXTENSIONS.BULLET_LIST, CORE_EXTENSIONS.ORDERED_LIST, CORE_EXTENSIONS.TASK_LIST]);
const ITEMS = new Set<string>([CORE_EXTENSIONS.LIST_ITEM, CORE_EXTENSIONS.TASK_ITEM]);
const isList = (node: Node | null) => !!node && LISTS.has(node.type.name);
const isItem = (node: Node) => ITEMS.has(node.type.name);

/** The caret, where it is in a text and nothing is selected. */
const caretOf = ({ state: { selection } }: Editor) => (selection instanceof TextSelection ? selection.$cursor : null);

/**
 * Joins the next text to the one that ends at `end`, where an item of a list begins or ends between the two. All else that
 * the item of the next text holds, its own items too, comes along behind it, so that nothing goes but the break. False
 * where what is next is no text, or is in another cell of a table.
 */
const joinNextText = (tr: Transaction, end: number) => {
  const $end = tr.doc.resolve(end);
  const behind = $end.after();
  const next = Selection.findFrom(tr.doc.resolve(behind), 1);
  if (!(next instanceof TextSelection)) return false;
  const { $from: $next } = next;
  const shared = $end.sharedDepth($next.pos);
  const between = [$end, $next].flatMap(($text) =>
    Array.from({ length: $text.depth - shared }, (_, index) => $text.node(shared + 1 + index))
  );
  if (!between.some(isItem) || between.some(({ type }) => type.spec.isolating)) return false;

  let depth = $next.depth;
  let moved = Fragment.from($next.parent);
  if (isItem($next.node(-1)) && $next.index(-1) === 0) moved = $next.node(--depth).content;
  // what holds nothing else goes with it
  while (depth > shared + 1 && $next.node(depth - 1).childCount === 1) depth--;
  tr.delete($next.before(depth), $next.after(depth)).insert(behind, moved).join(behind);
  return true;
};

/** Joins the text at the caret to the last one of the block that ends at `end`, or selects what is no text there. */
const joinToTextAbove = ({ state, view }: Editor, end: number) => {
  const { tr } = state;
  let above = tr.doc.resolve(end).nodeBefore;
  while (above?.lastChild && !above.isTextblock && !above.type.spec.isolating) {
    above = above.lastChild;
    end--;
  }
  if (!above) return false;
  if (!above.isTextblock) tr.setSelection(NodeSelection.create(tr.doc, end - above.nodeSize));
  else if (joinNextText(tr, end - 1)) tr.setSelection(TextSelection.create(tr.doc, end - 1));
  view.dispatch(tr.scrollIntoView());
  return true;
};

export const handleBackspace = (editor: Editor) => {
  // what an input rule has just made is taken back first
  if (editor.commands.undoInputRule()) return true;
  const $caret = caretOf(editor);
  if (!$caret || $caret.parentOffset > 0) return false;
  const item = $caret.node(-1);
  if (isList(item.maybeChild($caret.index(-1) - 1))) return joinToTextAbove(editor, $caret.before());
  if (!isItem(item) || $caret.index(-1) > 0) return false;

  const isNested = isItem($caret.node(-3));
  const hasItems = item.content.content.some(isList);
  if ($caret.index(-2) > 0) {
    // ProseMirror makes it a paragraph of the item above it; one that is not nested, and has no items, leaves the list
    return !isNested && !hasItems && editor.commands.liftListItem(item.type.name);
  }
  // ProseMirror takes a list's first item out, but not one that has items: it would select what is above, for the next
  // Backspace to delete
  if (isNested && hasItems) return joinToTextAbove(editor, $caret.before(-2));
  return editor.commands.joinBackward() || editor.commands.liftListItem(item.type.name);
};

export const handleDelete = (editor: Editor) => {
  const $caret = caretOf(editor);
  if (!$caret || $caret.parentOffset < $caret.parent.content.size) return false;
  // an empty paragraph goes itself, and the list below it stays
  if (!$caret.parent.content.size && !isItem($caret.node(-1))) return false;
  const { tr } = editor.state;
  if (!joinNextText(tr, $caret.pos)) return false;
  editor.view.dispatch(tr.scrollIntoView());
  return true;
};
