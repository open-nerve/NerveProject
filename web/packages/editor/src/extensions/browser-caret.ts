/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { Extension } from "@tiptap/core";
import { Plugin, PluginKey, Selection } from "@tiptap/pm/state";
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
 * Puts the caret back where the user left it. A browser puts its own into the first text as the focus comes other than by
 * the mouse, and ProseMirror would take that for the user's: it does put its own back, but not if it hears of the browser's
 * later than 200 ms, as on a page that is busy with what has closed, nor if the text begins with an image.
 */
const putBack = (view: EditorView) => {
  if (!view.hasFocus()) return;
  const { doc, selection, tr } = view.state;
  // Nobody has been anywhere yet. That start may be an image, which the next letter would replace.
  if (selection.eq(Selection.atStart(doc))) return;
  const browsers = view.dom.ownerDocument.getSelection();
  if (!browsers?.isCollapsed || !browsers.anchorNode || !view.dom.contains(browsers.anchorNode)) return;
  const first = Selection.findFrom(doc.resolve(0), 1, true);
  if (!first || view.posAtDOM(browsers.anchorNode, browsers.anchorOffset) > first.from) return;
  view.focus();
  // the browser has gone to its own
  view.dispatch(tr.scrollIntoView());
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
        props: {
          handleDOMEvents: {
            keydown: look,
            // Before the page hears of anything else, but behind what gives the focus, which may have a place of its own for
            // the caret. The mouse puts it into the text only later.
            focus: (view) => {
              queueMicrotask(() => putBack(view));
              return false;
            },
          },
        },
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
