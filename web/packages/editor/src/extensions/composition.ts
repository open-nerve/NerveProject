/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";

/**
 * Keeps the plugins from adding changes of their own to what an input method is composing. Where one makes ProseMirror
 * draw the text anew, the input method starts over and leaves what was spelled so far: "z中" for "中". The cell that a table
 * lacks, for one, is added with the next edit in that table.
 */
export const CompositionExtension = Extension.create({
  name: "composition",

  addProseMirrorPlugins() {
    const { editor } = this;
    return [
      new Plugin({
        key: new PluginKey("composition"),
        // A change that a plugin appends comes with the state that the change before it made, which is not shown yet.
        filterTransaction: (tr, state) => !(tr.docChanged && editor.view.composing && state !== editor.state),
      }),
    ];
  },
});
