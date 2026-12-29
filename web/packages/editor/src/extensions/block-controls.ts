/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { Extension } from "@tiptap/core";
import { NodeSelection, Plugin, PluginKey, Selection, TextSelection } from "@tiptap/pm/state";
import type { EditorState, SelectionBookmark } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { isComposing } from "@nerve/utils";
// constants
import { CORE_EXTENSIONS } from "@/constants/extension";
// local imports
import { cellInPlace, handlesAt } from "./table/plugins/drag-handles/utils";

// Blocks have controls in the text: the checkbox of a task, the icon of a callout, the handles of a table. As stops of the
// Tab key they would be in the way of everybody who leaves the text by it, and a page with a long text would scroll back to
// them. Where the text is edited, they are none (controlTabIndex): Alt-F10 goes to those of the block with the caret.

/**
 * The tabIndex of a control in the text that is edited. A browser takes it for -1; Headless UI does not, and passes over
 * that one: the dialog of an image would give the focus to the text around its button, with the caret at the start.
 */
export const CONTROL_TAB_INDEX = -2;
const CONTROLS = `[tabindex="${CONTROL_TAB_INDEX}"]`;

/** That of a control which is there for readers as well: for them it is a stop like any other. */
export const controlTabIndex = (isEditable: boolean) => (isEditable ? CONTROL_TAB_INDEX : undefined);

const STEPS: Partial<Record<string, 1 | -1>> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/**
 * From the first control on until the text has the focus again, or a pointer is pressed: the control that had it last,
 * and the selection that the text had. That is what comes back, whatever the controls have done and selected for it.
 * With a pointer it begins as something is chosen from the menu of a control.
 */
type Visit = { control: HTMLElement; selection: SelectionBookmark; isByPointer?: true };
const KEY = new PluginKey<Visit | null>("blockControls");

export const isOnControl = (state: EditorState) => !!KEY.getState(state);

/** For a pointer: gives the text this selection once what is chosen has been done. */
export const startVisit = (view: EditorView, control: HTMLElement, selection: Selection) => {
  const visit: Visit = { control, selection: selection.getBookmark(), isByPointer: true };
  view.dispatch(view.state.tr.setMeta(KEY, visit));
};

/** The block that the actions beside the text are for. */
export const selectedBlockPosition = (selection: Selection) => {
  if (selection instanceof NodeSelection) return selection.from;
  const { $from } = selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    const name = $from.node(depth).type.name;
    if (name === CORE_EXTENSIONS.LIST_ITEM || name === CORE_EXTENSIONS.TASK_ITEM) return $from.before(depth);
  }
  return $from.depth > 0 ? $from.before($from.depth) : null;
};

const isShown = (control: HTMLElement) => control.checkVisibility?.() !== false;

const controlsIn = (element: Node | null, content?: Node) =>
  element instanceof HTMLElement
    ? Array.from(element.querySelectorAll<HTMLElement>(CONTROLS)).filter(
        (control) =>
          !content?.contains(control) &&
          !control.matches(":disabled") &&
          !control.querySelector(CONTROLS) &&
          isShown(control)
      )
    : [];

/** The controls of the block with the caret and of each one around it, the innermost first, then the block's actions. */
const controlsAt = (view: EditorView): HTMLElement[] => {
  const { state } = view;
  const selection = KEY.getState(state)?.selection.resolve(state.doc) ?? state.selection;
  const { $from } = selection;
  const controls = selection instanceof NodeSelection ? controlsOf(view, selection.from) : [];
  for (let depth = $from.depth; depth > 0; depth--) {
    if ($from.node(depth).type.spec.tableRole === "table") controls.push(...handlesAt(view, $from, depth));
    controls.push(...controlsOf(view, $from.before(depth)));
  }
  // those in the line, such as the person that a mention links to
  if ($from.parent.isTextblock) controls.push(...controlsIn(view.domAtPos($from.start(), 0).node));
  const actions = view.dom.parentElement?.querySelector<HTMLElement>(
    ":scope > .editor-side-menu > .editor-drag-handle"
  );
  if (actions && isShown(actions) && selectedBlockPosition(selection) !== null) controls.push(actions);
  return controls;
};

/** Those of a block alone, without what the blocks in it have. */
const controlsOf = (view: EditorView, pos: number) => {
  const isLeaf = view.state.doc.nodeAt(pos)?.isLeaf;
  return controlsIn(view.nodeDOM(pos), isLeaf ? undefined : view.domAtPos(pos + 1, 0).node);
};

/**
 * How a control gets the focus. By itself, a browser marks none that a script gives after a click of the mouse. TypeScript
 * does not know the option yet, and takes one that it does not know only beside one that it knows.
 */
const SHOWN = { focusVisible: true, preventScroll: false };

/** Gives the focus to a control, or back to the text, and the text its own selection. */
const goTo = (view: EditorView, control?: HTMLElement) => {
  const { state } = view;
  const visit = KEY.getState(state);
  const selection = visit?.selection ?? state.selection.getBookmark();
  const tr = state.tr
    .setSelection(selection.resolve(state.doc))
    .setMeta(KEY, control ? ({ control, selection } satisfies Visit) : null);
  // For a control too: the actions of a block are beside what is in sight of it. A pointer has the page where it wants it.
  view.dispatch(visit?.isByPointer ? tr : tr.scrollIntoView());
  if (control) control.focus(SHOWN);
  else view.focus();
};

/** The keys that go from one control to another and back to the text. */
export const handleControlKey = (view: EditorView, event: KeyboardEvent) => {
  const { key, target } = event;
  if (!(target instanceof HTMLElement) || target === view.dom || isComposing(event)) return;
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  // what the control itself does with the key, as the one that resizes an image by the arrows
  if (target.getAttribute("aria-keyshortcuts")?.split(" ").includes(key)) return;
  const step = key === "Tab" ? (event.shiftKey ? -1 : 1) : STEPS[key];
  if (!step && key !== "Escape") return;
  const controls = controlsAt(view);
  const index = controls.indexOf(target);
  if (index < 0) return;
  if (step) goTo(view, controls.at((index + step) % controls.length));
  else {
    // The choices beside a control close as they open, by a click on it. A menu outside of the text has the focus itself.
    const opened = controls.find((control) => control.ariaExpanded === "true");
    opened?.click();
    goTo(view, opened);
  }
  event.preventDefault();
  event.stopPropagation();
};

/** A key pressed on a control is none of the text's: Enter there breaks no line, and a letter replaces no selection. */
const isOfControl = (view: EditorView, { target, ctrlKey, metaKey }: KeyboardEvent) =>
  target !== view.dom && target instanceof HTMLElement && target.matches(CONTROLS) && !ctrlKey && !metaKey;

export const BlockControlsExtension = Extension.create({
  name: "blockControls",

  addKeyboardShortcuts() {
    return {
      "Alt-F10": ({ editor: { view } }) => {
        const [first] = controlsAt(view);
        if (!view.editable || !first) return false;
        goTo(view, first);
        return true;
      },
    };
  },

  addProseMirrorPlugins() {
    // since the focus has come to the text
    let isUntouched = false;
    return [
      new Plugin<Visit | null>({
        key: KEY,
        state: {
          init: () => null,
          apply: (tr, visit, { doc, selection }, after) => {
            const next = tr.getMeta(KEY) as Visit | null | undefined;
            if (next !== undefined) return next;
            // a menu selects what it is for, for as long as it is open
            if (!visit || !tr.docChanged) return visit;
            const own = visit.selection.resolve(doc);
            // The editor's own selection stays on an image that is changed. A bookmark of it would not.
            if (own instanceof NodeSelection && own.eq(selection))
              return { ...visit, selection: after.selection.getBookmark() };
            const { mapping } = tr;
            const $cell = cellInPlace(own.$from, mapping, after.doc);
            if ($cell) return { ...visit, selection: Selection.near($cell).getBookmark() };
            // A cell that is emptied gets another text: a caret goes before that and into it, not behind it to the next cell.
            const before = {
              map: (pos: number) => mapping.map(pos, -1),
              mapResult: (pos: number) => mapping.mapResult(pos),
            };
            return { ...visit, selection: visit.selection.map(own instanceof TextSelection ? before : mapping) };
          },
        },
        props: {
          handleDOMEvents: {
            keydown: (view, event) => {
              if (isOfControl(view, event)) return true;
              // An Enter that is held down goes on where the focus has gone from what it has pressed. In the text of a
              // comment, it would send that.
              if (isUntouched && event.repeat && event.key === "Enter") {
                event.preventDefault();
                return true;
              }
              isUntouched = false;
              return false;
            },
            keypress: isOfControl,
            // What a menu does ends with the focus in the text. On a phone that comes first, and the change behind it.
            focus: (view) => {
              isUntouched = true;
              queueMicrotask(() => {
                if (!view.isDestroyed && view.hasFocus() && isOnControl(view.state)) goTo(view);
              });
              return false;
            },
          },
        },
        view: (view) => {
          const { dom } = view;
          const handleKey = (event: KeyboardEvent) => handleControlKey(view, event);
          // before the control, and before what else hears of an Escape: a page or a dialog closes at it
          dom.addEventListener("keydown", handleKey, true);
          // A control may go with what it did: a color is chosen, an upload is over. The focus is on no element then, or a
          // dialog around the text takes it (keepFocusIn), where a key writes nothing and an Escape closes the dialog.
          const observer = new MutationObserver(() => {
            const visit = KEY.getState(view.state);
            const { activeElement } = dom.ownerDocument;
            const isAround = !activeElement || (activeElement !== dom && activeElement.contains(dom));
            if (visit && !visit.control.isConnected && isAround) goTo(view);
          });
          // A pointer goes where it likes, and the caret with it: in the text, or to its end, by the button that is there.
          const end = () => view.dispatch(view.state.tr.setMeta(KEY, null));
          const stopWatching = () => {
            observer.disconnect();
            dom.ownerDocument.removeEventListener("mousedown", end, true);
          };
          return {
            update: () => {
              if (!isOnControl(view.state)) return stopWatching();
              observer.observe(dom, { childList: true, subtree: true });
              dom.ownerDocument.addEventListener("mousedown", end, true);
            },
            destroy: () => {
              dom.removeEventListener("keydown", handleKey, true);
              stopWatching();
            },
          };
        },
      }),
    ];
  },
});
