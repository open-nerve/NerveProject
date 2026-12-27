/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";

/**
 * What Base UI, Floating UI and Headless UI write on the page's elements around a panel that is open. They go into the
 * editor when the panel's button is in a block, and when the document has a region that is read out, such as the one of
 * an image not chosen yet.
 */
const MARKS = new Set<string | null>(["data-base-ui-inert", "data-floating-ui-inert", "aria-hidden", "inert"]);

/** ProseMirror's own reader of the changes that others make to the editor's elements; it is not in its types. */
type DOMObserver = { registerMutation: (mutation: MutationRecord, added: Node[]) => unknown };

/**
 * Passes over the marks of a panel that opens. ProseMirror would take them for changes of the text, and draw again every
 * block from the first one marked to the last: a block between the two loses what it has open, the panel itself with it.
 */
export const PanelMarksExtension = Extension.create({
  name: "panelMarks",

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey("panelMarks"),
        view: (view) => {
          const { domObserver } = view as EditorView & { domObserver: DOMObserver };
          const { registerMutation } = domObserver;
          domObserver.registerMutation = (mutation, added) =>
            mutation.type === "attributes" && MARKS.has(mutation.attributeName)
              ? null
              : registerMutation.call(domObserver, mutation, added);
          return {
            destroy: () => {
              domObserver.registerMutation = registerMutation;
            },
          };
        },
      }),
    ];
  },
});
