/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";

/** ProseMirror's own reader of what the browser has done in the editor's elements; it is not in its types. */
type DOMObserver = { flush: () => void };

const MOUSE = ["mousedown", "mouseup"];

/** Has ProseMirror look where the browser's caret is. It takes nothing from what comes next. */
const look = (view: EditorView) => {
  (view as EditorView & { domObserver: DOMObserver }).domObserver.flush();
  return false;
};

/**
 * Has the editor know where the caret is when that is needed. A browser moves its caret at a click or an arrow key, and only
 * says so with the next frame. A page that was busy hands over what the user does next before that, which would be done to
 * the selection from before: a Tab adds a row to the table that the caret has left, a Backspace deletes what is selected no
 * more, and a button of the toolbar changes how that looks.
 *
 * ProseMirror looks by itself only as an input method begins to compose. The keys of one do not get here (CoreEditorProps).
 */
export const BrowserCaretExtension = Extension.create({
  name: "browserCaret",

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey("browserCaret"),
        props: { handleDOMEvents: { keydown: look } },
        // At a press and a release of the mouse anywhere on the page, before anything else hears of it. What is pressed takes
        // the focus next, and ProseMirror reads no caret in a text without the focus. What is let go may have been dragged over
        // the cells of a table, which are selected as such only for as long as prosemirror-tables says so: until the release.
        view: (view) => {
          const { ownerDocument } = view.dom;
          const lookAtMouse = () => void look(view);
          for (const type of MOUSE) ownerDocument.addEventListener(type, lookAtMouse, true);
          return {
            destroy: () => {
              for (const type of MOUSE) ownerDocument.removeEventListener(type, lookAtMouse, true);
            },
          };
        },
      }),
    ];
  },
});
