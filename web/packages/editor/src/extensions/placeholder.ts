/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Placeholder } from "@tiptap/extension-placeholder";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { RefObject } from "react";
// constants
import { CORE_EXTENSIONS } from "@/constants/extension";
// types
import type { IEditorProps } from "@/types";

type TArgs = {
  /** Read each time the placeholder is drawn: the editor keeps this extension through every later render of its host. */
  placeholder?: RefObject<IEditorProps["placeholder"]>;
  showPlaceholderOnEmpty: IEditorProps["showPlaceholderOnEmpty"];
};

/** Nothing but the one empty paragraph that a new document is. */
const isBlank = (doc: ProseMirrorNode) => doc.eq(doc.type.createAndFill()!);

export const CustomPlaceholderExtension = (args: TArgs) => {
  const { placeholder: latestPlaceholder, showPlaceholderOnEmpty = false } = args;

  return Placeholder.configure({
    placeholder: ({ editor, node }) => {
      if (!editor.isEditable) return "";

      if (node.type.name === CORE_EXTENSIONS.HEADING) return `Heading ${node.attrs.level}`;

      const shouldHidePlaceholder =
        editor.isActive(CORE_EXTENSIONS.TABLE) ||
        editor.isActive(CORE_EXTENSIONS.CODE_BLOCK) ||
        editor.isActive(CORE_EXTENSIONS.IMAGE) ||
        editor.isActive(CORE_EXTENSIONS.CUSTOM_IMAGE);

      if (shouldHidePlaceholder) return "";

      if (showPlaceholderOnEmpty) {
        const isDocumentEmpty = editor.state.doc.textContent.length === 0;
        if (!isDocumentEmpty) {
          return "";
        }
      }

      const placeholder = latestPlaceholder?.current;
      if (placeholder) {
        if (typeof placeholder === "string") return placeholder;
        else return placeholder(editor.isFocused, isBlank(editor.state.doc));
      }

      return "Press '/' for commands...";
    },
    includeChildren: true,
  });
};
