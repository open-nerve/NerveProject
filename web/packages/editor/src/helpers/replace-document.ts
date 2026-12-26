/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
// constants
import { CORE_EDITOR_META } from "@/constants/meta";

/**
 * Puts another document, given as stored HTML, in place of the editor's. The caret keeps its position as far as the new
 * document reaches, the focus stays where it is, and undo ends here: the old document is not the user's to bring back.
 */
export const replaceDocument = (editor: Editor, html: string, emitUpdate: boolean) => {
  const { head } = editor.state.selection;
  editor
    .chain()
    .setContent(html, emitUpdate)
    .command(({ tr }) => {
      const $caret = tr.doc.resolve(Math.min(head, tr.doc.content.size));
      tr.setSelection(TextSelection.between($caret, $caret)).setMeta(CORE_EDITOR_META.REPLACES_DOCUMENT, { html });
      return true;
    })
    .run();
};
