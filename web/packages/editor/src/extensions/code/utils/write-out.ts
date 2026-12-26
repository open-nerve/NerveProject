/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Node } from "@tiptap/pm/model";
import type { Transaction } from "@tiptap/pm/state";
import { ReplaceStep } from "@tiptap/pm/transform";
import type { Transform } from "@tiptap/pm/transform";

/** The text of a mention, an emoji or a line break, as it is copied too. */
export const textOf = (node: Node): string => node.type.spec.toText?.({ node }) ?? "";

/**
 * Code holds nothing but text. From a block that becomes code, or is joined to it, ProseMirror deletes all else, each node
 * in a step of its own. This puts the text of a mention or an emoji where it was, for the steps of tr and of the changes
 * that came before.
 */
export const writeOut = (tr: Transaction, before: readonly Transform[] = []) => {
  const changes = [...before, tr];
  const texts: { at: number; text: string }[] = [];
  changes.forEach(({ docs, mapping, steps }, nth) => {
    // the last one that was deleted is the first in the block
    for (let index = steps.length - 1; index >= 0; index--) {
      const step = steps[index];
      if (!(step instanceof ReplaceStep) || step.slice.size || step.to - step.from !== 1) continue;
      const deleted = docs[index]!.nodeAt(step.from);
      const text = deleted && textOf(deleted);
      if (!text) continue;
      const since = [mapping.slice(index + 1), ...changes.slice(nth + 1).map((change) => change.mapping)];
      const place = (side: 1 | -1) => since.reduce((pos, change) => change.map(pos, side), step.from);
      // What has been put there since is its text: these steps are done again after an undo, or were seen to before.
      if (place(-1) !== place(1)) continue;
      if (tr.doc.resolve(place(1)).parent.type.spec.code) texts.push({ at: place(1), text });
    }
  });
  const done = tr.steps.length;
  for (const { at, text } of texts) tr.insert(tr.mapping.slice(done).map(at), tr.doc.type.schema.text(text));
  return tr;
};
