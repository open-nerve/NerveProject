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
 * Puts the caret back where the user left it, if the browser has put its own at the start instead. It does as the focus comes
 * other than by a press, and ProseMirror would take that for the user's: it does put its own back, but not if it hears of the
 * browser's later than 200 ms, as on a page that is busy with what has closed, nor if the text begins with an image.
 */
const putBack = (view: EditorView): boolean => {
  if (!view.hasFocus()) return false;
  const { doc, selection } = view.state;
  // Nobody has been anywhere yet. That start may be an image, which the next letter would replace.
  if (selection.eq(Selection.atStart(doc))) return false;
  const browsers = view.dom.ownerDocument.getSelection();
  if (!browsers?.isCollapsed || !browsers.anchorNode || !view.dom.contains(browsers.anchorNode)) return false;
  const first = Selection.findFrom(doc.resolve(0), 1, true);
  if (!first) return false;
  const at = view.posAtDOM(browsers.anchorNode, browsers.anchorOffset);
  if (at > first.from || (selection.empty && at === selection.from)) return false;
  view.focus();
  return true;
};

/** Has the focus find the caret where the user left it (putBack), but for the focus that a press in the text gives it. */
const caretAtReturn = (view: EditorView) => {
  const { dom } = view;
  // A press has a place of its own for the caret, but the browser goes there only behind the focus: until then it is where it
  // was last, which may be the start.
  let isPressed = false;
  let isWindows = false;
  let frame = 0;
  const heard = new AbortController();
  const { signal } = heard;

  const blur = () => {
    cancelAnimationFrame(frame);
    isPressed = false;
    // The window loses the focus and has it again, and the text has never lost its own.
    isWindows = view.hasFocus();
  };
  const press = ({ target }: Event) => {
    cancelAnimationFrame(frame);
    isPressed = dom.contains(target as Node);
  };
  const focus = () => {
    if (isPressed || isWindows) return;
    // Before the page hears of anything else, but behind what gives the focus, which may have a place of its own for the caret.
    queueMicrotask(() => {
      if (!putBack(view)) return;
      // The browser has gone to its own. The page follows only behind the presses that it has yet to hear of, and not if there
      // is one: that was made on what is seen now, and would be at another line of the text.
      frame = requestAnimationFrame(() => view.dispatch(view.state.tr.scrollIntoView()));
    });
  };
  dom.addEventListener("blur", blur, { signal });
  dom.addEventListener("focus", focus, { signal });
  dom.ownerDocument.addEventListener("pointerdown", press, { capture: true, signal });
  return {
    destroy: () => heard.abort(),
  };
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
      new Plugin({ key: new PluginKey("caretAtReturn"), view: caretAtReturn }),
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
