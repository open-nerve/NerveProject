/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { imageDocumentReady } from "@/extensions/custom-image/input";
import type { Editor } from "@tiptap/core";
// nerve imports
import { convertHTMLToMarkdown } from "@nerve/utils";
// components
import { getEditorMenuItems } from "@/components/menus";
// types
import type { EditorRefApi, IEditorProps, TEditorCommands } from "@/types";
// local imports
import { replaceDocument } from "./replace-document";
import { writeHTML } from "./write-html";

type TArgs = Pick<IEditorProps, "getEditorMetaData"> & {
  editor: Editor | null;
};

export const getEditorRefHelpers = (args: TArgs): EditorRefApi => {
  const { editor, getEditorMetaData } = args;

  return {
    blur: () => editor?.commands.blur(),
    clearEditor: (emitUpdate = false) => {
      if (editor) replaceDocument(editor, "<p></p>", emitUpdate);
    },
    getMarkDown: () => {
      if (!editor) return "";
      const editorHTML = writeHTML(editor.state.doc);
      const metaData = getEditorMetaData(editorHTML);
      // convert to markdown
      const markdown = convertHTMLToMarkdown({
        description_html: editorHTML,
        metaData,
      });
      return markdown;
    },
    isAnyDropbarOpen: () => {
      if (!editor) return false;
      const utilityStorage = editor.storage.utility;
      return utilityStorage.activeDropbarExtensions.length > 0;
    },
    setEditorValue: (content, emitUpdate = false) => {
      if (editor) replaceDocument(editor, content, emitUpdate);
    },
    executeMenuItemCommand: (props) => {
      const { itemKey } = props;
      const editorItems = getEditorMenuItems(editor);

      const getEditorMenuItem = (candidateKey: TEditorCommands) =>
        editorItems.find((item) => item.key === candidateKey);

      getEditorMenuItem(itemKey)?.command(props);
    },
    focus: (focusOptions) => editor?.commands.focus(focusOptions),
    isEditorReadyToDiscard: () => !!editor && imageDocumentReady(editor),
    isMenuItemActive: (props) => {
      const { itemKey } = props;
      const editorItems = getEditorMenuItems(editor);

      const getEditorMenuItem = (candidateKey: TEditorCommands) =>
        editorItems.find((item) => item.key === candidateKey);
      const item = getEditorMenuItem(itemKey);
      if (!item) return false;

      return item.isActive(props);
    },
    onStateChange: (callback) => {
      // Subscribe to editor state changes
      editor?.on("transaction", callback);

      // Return a function to unsubscribe to the continuous transactions of
      // the editor on unmounting the component that has subscribed to this
      // method
      return () => {
        editor?.off("transaction", callback);
      };
    },
  };
};
