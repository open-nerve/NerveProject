/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { Extension, extensions, getExtensionField } from "@tiptap/core";
import type { Editor, RawCommands } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { TableMap } from "@tiptap/pm/tables";
// constants
import { CORE_EDITOR_META } from "@/constants/meta";
// helpers
import { readStoredHTML } from "@/helpers/stored-html";
import { writeHTML } from "@/helpers/write-html";
// local imports
import { wholeTable } from "./table/plugins/table-editing";

/** The stored HTML that the host last put in the editor, and the document that became of it. */
type OpenedDocument = { html: string; doc: ProseMirrorNode };

const openedDocumentKey = new PluginKey<OpenedDocument | undefined>("openedDocument");

const openedDocument = (initial: string | undefined) =>
  new Plugin<OpenedDocument | undefined>({
    key: openedDocumentKey,
    state: {
      init: (_config, { doc }) => (initial === undefined ? undefined : { html: initial, doc }),
      apply(tr, opened) {
        // what other plugins append to a replacement, such as one list for two side by side, is part of the new document
        const replacement = (tr.getMeta("appendedTransaction") ?? tr).getMeta(CORE_EDITOR_META.REPLACES_DOCUMENT);
        return replacement ? { html: replacement.html, doc: tr.doc } : opened;
      },
    },
  });

/**
 * Whether nothing of a document has changed but that a table got the cells that it lacked, which it does with the first
 * letter typed in it and keeps when that letter goes again.
 */
const isUnchanged = (opened: ProseMirrorNode, current: ProseMirrorNode): boolean => {
  if (opened === current) return true;
  if (opened.isTextblock || opened.type !== current.type) return opened.eq(current);
  const isMadeWhole = opened.type.spec.tableRole === "table" && !TableMap.get(current).problems;
  const before = isMadeWhole ? wholeTable(opened) : opened;
  return (
    before.sameMarkup(current) &&
    before.childCount === current.childCount &&
    before.children.every((child, index) => isUnchanged(child, current.child(index)))
  );
};

/**
 * The document as HTML. As long as it is the one that was opened, or once it is that again, this is the HTML it was opened
 * from, to the letter: the editor writes the same document in other words than an API client does, which is no change.
 */
export const getDocumentHTML = (editor: Editor): string => {
  const opened = openedDocumentKey.getState(editor.state);
  return opened && isUnchanged(opened.doc, editor.state.doc) ? opened.html : writeHTML(editor.state.doc);
};

/**
 * Reads every string that is to become the document, the initial content and setContent's, as stored HTML. TipTap's own
 * reading drops a text that is one line break even between two lines of code, and keeps the others as spaces.
 */
export const StoredHTMLExtension = () => {
  let initial: string | undefined;

  return Extension.create({
    name: "storedHTML",

    // the schema exists by now, and the document is built from options.content right after, before the plugins
    onBeforeCreate() {
      const { options, schema } = this.editor;
      initial = typeof options.content === "string" ? options.content : undefined;
      if (initial !== undefined) options.content = readStoredHTML(initial, schema);
    },

    addCommands() {
      const { setContent } = getExtensionField<() => RawCommands>(extensions.Commands, "addCommands")();
      return {
        setContent:
          (content, ...rest) =>
          (props) =>
            setContent(
              typeof content === "string" ? readStoredHTML(content, props.editor.schema) : content,
              ...rest
            )(props),
      };
    },

    addProseMirrorPlugins: () => [openedDocument(initial)],
  });
};
