/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { AnyExtension, CommandProps } from "@tiptap/core";
import { redo, redoDepth } from "@tiptap/pm/history";
import { Plugin, PluginKey, Selection } from "@tiptap/pm/state";
import { Mapping } from "@tiptap/pm/transform";
import type { Step } from "@tiptap/pm/transform";
import type { EditorView } from "@tiptap/pm/view";
// constants
import { CORE_EDITOR_META } from "@/constants/meta";
// extensions
import { isCellSelection } from "./table/table/utilities/helpers";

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

/** What repaired the document since the last undo, and all changes since the first of them. `at` is where in these it is. */
type Repairs = { inverses: { step: Step; at: number }[]; changes: Mapping };

const NO_REPAIRS: Repairs = { inverses: [], changes: new Mapping() };
const repairsKey = new PluginKey<Repairs>("repairsSinceUndo");

const RepairsPlugin = () =>
  new Plugin<Repairs>({
    key: repairsKey,
    state: {
      init: () => NO_REPAIRS,
      apply(tr, repairs, _before, after) {
        const repair = tr.getMeta(CORE_EDITOR_META.REPAIRS);
        // With nothing to redo they stay. The history is the plugin before this one, so `after` has it already.
        if (repair === "undone" || !redoDepth(after)) return NO_REPAIRS;
        const { inverses, changes } = repairs;
        if (repair !== "made" && !inverses.length) return repairs;
        const made =
          repair === "made"
            ? tr.steps.map((step, index) => ({ step: step.invert(tr.docs[index]), at: changes.maps.length + index }))
            : [];
        return { inverses: [...inverses, ...made], changes: new Mapping([...changes.maps, ...tr.mapping.maps]) };
      },
    },
  });

/**
 * Takes back what repaired the document since the last undo, and says whether there was anything. What is to be done again
 * may have the same repair in it, which would then be there twice.
 */
const takeRepairsBack = (view: EditorView): boolean => {
  const { inverses, changes } = repairsKey.getState(view.state)!;
  if (!inverses.length) return false;
  const { selection, tr } = view.state;
  // Selected rows or columns cannot be followed into a table that lacks cells again. The redo selects what it did then.
  if (isCellSelection(selection)) tr.setSelection(Selection.near(tr.doc.resolve(selection.$anchorCell.pos + 1)));
  const mapping = new Mapping([...changes.maps]);
  for (const { step, at } of inverses.toReversed()) {
    const mapped = step.map(mapping.slice(at + 1));
    if (mapped && !tr.maybeStep(mapped).failed) mapping.appendMap(tr.mapping.maps.at(-1)!, at);
  }
  tr.setMeta(CORE_EDITOR_META.REPAIRS, "undone");
  view.dispatch(tr.setMeta(CORE_EDITOR_META.ADD_TO_HISTORY, false).setMeta("preventUpdate", true));
  return true;
};

/** Has the redo that a menu of the browser asks for do the same as ours. */
const redoingFromMenu = (plugin: Plugin): Plugin => {
  const { spec } = plugin;
  const beforeinput = spec.props!.handleDOMEvents!.beforeinput!;
  return new Plugin({
    ...spec,
    props: {
      handleDOMEvents: {
        beforeinput(view, event) {
          if (event.inputType === "historyRedo") takeRepairsBack(view);
          return beforeinput.call(this, view, event);
        },
      },
    },
  });
};

/** TipTap's history extension with these plugins. */
export const withHistoryPerDocument = (extension: AnyExtension): AnyExtension =>
  extension.extend({
    addCommands() {
      return {
        ...this.parent?.(),
        redo:
          () =>
          ({ view, state, tr, dispatch }: CommandProps) => {
            if (!dispatch || !takeRepairsBack(view)) return redo(state, dispatch);
            // which has left `tr` behind
            tr.setMeta("preventDispatch", true);
            return redo(view.state, view.dispatch);
          },
      };
    },
    addProseMirrorPlugins() {
      const history = (this.parent?.() ?? []).map((plugin) => redoingFromMenu(endingAtReplacedDocument(plugin)));
      return [...history, RepairsPlugin()];
    },
  });
