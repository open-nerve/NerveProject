/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { Extension } from "@tiptap/core";
import { Mark } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import type { Transaction } from "@tiptap/pm/state";
// constants
import { CORE_EXTENSIONS } from "@/constants/extension";

const isLink = ({ type }: Mark) => type.name === CORE_EXTENSIONS.CUSTOM_LINK;

/**
 * Deletes what is selected to write over it, unless the browser can do that: over a piece of one text, which has the marks
 * that the new one gets. In a link, that text has to go on behind the piece.
 */
const deleteSelected = (tr: Transaction) => {
  const { $from, $to } = tr.selection;
  const text = $from.nodeAfter!;
  const marks = $from.marksAcross($to)!;
  const isPiece = text.isText && $to.pos - $from.pos <= text.nodeSize && Mark.sameSet(marks, text.marks);
  if (isPiece && ($to.textOffset || !marks.some(isLink))) return;
  // The paragraph may be empty until the first letter, but it is not cleared: a heading stays one.
  tr.deleteSelection().ensureMarks(marks).setMeta("preventClearDocument", true);
};

/**
 * Makes sure that an input method can go on with what it has started. Where ProseMirror draws the text anew around it, or
 * the browser moves on to another text, it leaves what was spelled so far: "z中" for "中".
 *
 * - No plugin adds a change of its own meanwhile. The cell that a table lacks, for one, comes with the next edit there.
 * - What is selected goes first. The browser would keep a mention in it, and at the end of a link write the first letter
 *   in the link and the others behind it, as it writes nothing at the end of a link.
 * - For the same reason nothing is composed in a link where it would be a text of its own, as with other marks than those
 *   around it. It is drawn beside the link until it is done, but in the document it is in the link from the start.
 */
export const CompositionExtension = Extension.create({
  name: "composition",

  addProseMirrorPlugins() {
    const { editor } = this;
    /** the link that is composed in, where it is not drawn */
    let link: Mark | undefined;
    return [
      new Plugin({
        key: new PluginKey("composition"),
        // A change that a plugin appends comes with the state that the change before it made, which is not shown yet.
        filterTransaction: (tr, state) => !(tr.docChanged && editor.view.composing && state !== editor.state),
        props: {
          handleDOMEvents: {
            compositionstart: (view) => {
              link = undefined;
              const { selection, tr } = view.state;
              // ProseMirror itself deletes a selection of more than text
              if (!(selection instanceof TextSelection) || !selection.$from.sameParent(selection.$to)) return false;
              if (!selection.empty) deleteSelected(tr);
              const { $from, empty } = tr.selection;
              const marks = tr.storedMarks ?? $from.marks();
              if (empty && (tr.storedMarks || !$from.textOffset)) link = marks.find(isLink);
              if (link) tr.setStoredMarks(link.removeFromSet(marks));
              if (tr.docChanged || link) view.dispatch(tr);
              return false;
            },
          },
          handleTextInput: (view, from, _to, text, change) => {
            if (!link || !view.composing) return false;
            view.dispatch(change().addMark(from, from + text.length, link));
            return true;
          },
        },
      }),
    ];
  },
});
