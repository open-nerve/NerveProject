/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { AnyExtension } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";
// constants
import { CORE_EDITOR_META } from "@/constants/meta";

// The history plugin, whose undo and redo end at a transaction that puts another document in place of the old one: the
// steps before it would bring the old document back, or, left out of the history, land anywhere in the new one. What
// other plugins append to such a transaction, such as one list for two side by side, is part of the new document and no
// step either.
const endingAtReplacedDocument = ({ spec }: Plugin): Plugin => {
  const history = spec.state!;
  return new Plugin({
    ...spec,
    state: {
      ...history,
      apply(tr, value, before, after) {
        const root = tr.getMeta("appendedTransaction") ?? tr;
        return root.getMeta(CORE_EDITOR_META.REPLACES_DOCUMENT)
          ? history.init.call(this, {}, after)
          : history.apply.call(this, tr, value, before, after);
      },
    },
  });
};

/** TipTap's history extension with that plugin. */
export const withHistoryPerDocument = (extension: AnyExtension): AnyExtension =>
  extension.extend({
    addProseMirrorPlugins() {
      return (this.parent?.() ?? []).map(endingAtReplacedDocument);
    },
  });
