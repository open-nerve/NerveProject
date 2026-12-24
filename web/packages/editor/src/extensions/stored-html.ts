/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { Extension, extensions, getExtensionField } from "@tiptap/core";
import type { RawCommands } from "@tiptap/core";
// helpers
import { readStoredHTML } from "@/helpers/stored-html";

/**
 * Reads every string that is to become the document, the initial content and setContent's, as stored HTML. TipTap's own
 * reading drops a text that is one line break even between two lines of code, and keeps the others as spaces.
 */
export const StoredHTMLExtension = Extension.create({
  name: "storedHTML",

  // the schema exists by now, and the document is built from options.content right after
  onBeforeCreate() {
    const { options, schema } = this.editor;
    if (typeof options.content === "string") options.content = readStoredHTML(options.content, schema).toJSON();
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
});
