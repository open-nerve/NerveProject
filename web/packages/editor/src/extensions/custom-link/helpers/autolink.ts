/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { Editor, NodeWithPos } from "@tiptap/core";
import { combineTransactionSteps, findChildrenInRange, getChangedRanges, getMarksBetween } from "@tiptap/core";
import type { MarkType, Node } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import type { EditorState, Transaction } from "@tiptap/pm/state";
// extensions
import { isInCode } from "@/extensions/code-inline/in-code";
// local imports
import { findLinks } from "./find-links";

/** The changes of a document so far that no link has been looked for in. */
type Changes = { before: Node; transactions: readonly Transaction[] };

/** Links the address that the changes have ended with white space, or a new line. */
const linkAddresses = (type: MarkType, { before, transactions }: Changes, state: EditorState) => {
  if (transactions.some((transaction) => transaction.getMeta("preventAutolink")) || before.eq(state.doc)) return;

  const { tr } = state;
  const transform = combineTransactionSteps(before, [...transactions]);
  const changes = getChangedRanges(transform);

  changes.forEach(({ newRange }) => {
    // Now let’s see if we can add new links.
    const nodesInChangedRanges = findChildrenInRange(state.doc, newRange, (node) => node.isTextblock);

    let textBlock: NodeWithPos | undefined;
    let textBeforeWhitespace: string | undefined;

    if (nodesInChangedRanges.length > 1) {
      // Grab the first node within the changed ranges (ex. the first of two paragraphs when hitting enter).
      textBlock = nodesInChangedRanges[0];
      textBeforeWhitespace = state.doc.textBetween(
        textBlock.pos,
        textBlock.pos + textBlock.node.nodeSize,
        undefined,
        " "
      );
    } else if (
      nodesInChangedRanges.length &&
      // We want to make sure to include the block separator argument to treat hard breaks like spaces.
      state.doc.textBetween(newRange.from, newRange.to, " ", " ").endsWith(" ")
    ) {
      textBlock = nodesInChangedRanges[0];
      textBeforeWhitespace = state.doc.textBetween(textBlock.pos, newRange.to, undefined, " ");
    }

    if (textBlock && textBeforeWhitespace) {
      const wordsBeforeWhitespace = textBeforeWhitespace.split(" ").filter((s) => s !== "");

      if (wordsBeforeWhitespace.length <= 0) {
        return;
      }

      const lastWordBeforeSpace = wordsBeforeWhitespace[wordsBeforeWhitespace.length - 1];
      const lastWordAndBlockOffset = textBlock.pos + textBeforeWhitespace.lastIndexOf(lastWordBeforeSpace);

      if (!lastWordBeforeSpace) {
        return;
      }

      findLinks(lastWordBeforeSpace)
        // Calculate link position.
        .map((link) => ({
          value: link.value,
          href: link.href,
          from: lastWordAndBlockOffset + link.start + 1,
          to: lastWordAndBlockOffset + link.end + 1,
        }))
        .filter((link) => !isInCode(state.doc, link.from, link.to))
        // Add link mark.
        .forEach((link) => {
          if (getMarksBetween(link.from, link.to, state.doc).some((item) => item.mark.type === type)) {
            return;
          }

          tr.addMark(
            link.from,
            link.to,
            type.create({
              href: link.href,
            })
          );
        });
    }
  });

  if (!tr.steps.length) {
    return;
  }

  return tr;
};

export function autolink(type: MarkType, editor: Editor): Plugin {
  /** What an input method composes: until it is done, nothing else may change (CompositionExtension). */
  let composed: Changes | undefined;
  return new Plugin({
    key: new PluginKey("autolink"),
    appendTransaction: (transactions, oldState, newState) => {
      if (!transactions.some((transaction) => transaction.docChanged)) return;
      const changes = {
        before: composed?.before ?? oldState.doc,
        transactions: [...(composed?.transactions ?? []), ...transactions],
      };
      composed = editor.view.composing ? changes : undefined;
      return composed ? undefined : linkAddresses(type, changes, newState);
    },
    props: {
      handleDOMEvents: {
        compositionend: (view) => {
          // ProseMirror takes 20 ms to be done with it, too.
          setTimeout(() => {
            if (!composed || view.composing || view.isDestroyed) return;
            const changes = composed;
            composed = undefined;
            const tr = linkAddresses(type, changes, view.state);
            // one undo takes both back
            if (tr) view.dispatch(tr.setMeta("appendedTransaction", changes.transactions.at(-1)));
          }, 25);
          return false;
        },
      },
    },
  });
}
