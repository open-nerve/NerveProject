/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { DirectEditorProps, EditorProps } from "@tiptap/pm/view";
// nerve utils
import { cn, isComposing } from "@nerve/utils";
// extensions
import { blankImages } from "@/extensions/image";
// helpers
import { processAssetDuplication } from "@/helpers/paste-asset";

/** How the text of every editor looks. */
export const TEXT_CLASS = "prose-brand prose-headings:font-display font-default max-w-full prose focus:outline-none";

type TArgs = {
  editable: boolean;
  editorClassName: string;
  attributes?: EditorProps["attributes"];
  label: string;
};

export const CoreEditorProps = (props: TArgs): EditorProps & Pick<DirectEditorProps, "plugins"> => {
  const { editable, editorClassName, attributes, label } = props;

  return {
    // the same list every time: with another one the view builds the views of all its plugins again
    plugins: blankImages,
    // TipTap initializes DOM attributes from an object; preserve a caller's existing function contract unchanged.
    attributes:
      typeof attributes === "function"
        ? attributes
        : {
            role: "textbox",
            "aria-label": label,
            // a missing value would be written out, as "undefined"
            ...(!editable && { "aria-readonly": "true" }),
            ...attributes,
            class: cn(TEXT_CLASS, editorClassName, attributes?.class),
          },
    handleDOMEvents: {
      // Leave IME keys to the browser before suggestion/keymap handlers run. Returning true here
      // stops ProseMirror's handlers without preventing the browser's composition default.
      keydown: (_view, event) => isComposing(event),
    },
    handlePaste: (view, event) => {
      if (!event.clipboardData) return false;

      const htmlContent = event.clipboardData.getData("text/nerve-editor-html");
      if (!htmlContent) return false;

      const { processedHtml } = processAssetDuplication(htmlContent);
      view.pasteHTML(processedHtml);
      return true;
    },
  };
};
