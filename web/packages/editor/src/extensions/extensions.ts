/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { Extensions } from "@tiptap/core";
import type { RefObject } from "react";
import { TextStyle } from "@tiptap/extension-text-style";
import { Underline } from "@tiptap/extension-underline";
// types
import type { IEditorProps } from "@/types";
// local imports
import { AttributeTypesExtension } from "./attribute-types";
import { BlockControlsExtension } from "./block-controls";
import { BrowserCaretExtension } from "./browser-caret";
import { CustomCalloutExtension } from "./callout";
import { CustomCodeBlockExtension } from "./code";
import { CustomCodeInlineExtension } from "./code-inline";
import { CompositionExtension } from "./composition";
import { CustomColorExtension } from "./custom-color";
import { CustomImageExtension } from "./custom-image/extension";
import { CustomLinkExtension } from "./custom-link";
import { ListKeymap } from "./custom-list-keymap";
import { EmojiExtension } from "./emoji/extension";
import { CustomHorizontalRule } from "./horizontal-rule";
import { ImageExtension } from "./image";
import { InlineTagExtension } from "./inline-tag";
import { CustomKeymap } from "./keymap";
import { LeaveBlockExtension } from "./leave-block";
import { LineBreakExtension } from "./line-breaks";
import { MarkdownPasteExtension } from "./markdown-paste";
import { CustomMentionExtension } from "./mentions";
import { PanelMarksExtension } from "./panel-marks";
import { PastedItemsExtension } from "./pasted-items";
import { CustomPlaceholderExtension } from "./placeholder";
import { CustomQuoteExtension } from "./quote";
import { CustomStarterKitExtension } from "./starter-kit";
import { StoredHTMLExtension } from "./stored-html";
import { Table, TableCell, TableHeader, TableRow } from "./table";
import { CustomTaskItemExtension, CustomTaskListExtension } from "./task-list";
import { CustomTextAlignExtension } from "./text-align";
import { CustomTypographyExtension } from "./typography";
import { UtilityExtension } from "./utility";

type TArguments = Pick<
  IEditorProps,
  "disabledExtensions" | "images" | "getEditorMetaData" | "mentionHandler" | "showPlaceholderOnEmpty"
> & {
  enableHistory: boolean;
  editable: boolean;
  placeholder?: RefObject<IEditorProps["placeholder"]>;
};

export const CoreEditorExtensions = (args: TArguments): Extensions => {
  const {
    disabledExtensions,
    enableHistory,
    images,
    getEditorMetaData,
    mentionHandler,
    placeholder,
    showPlaceholderOnEmpty,
    editable,
  } = args;

  const extensions = [
    CustomStarterKitExtension({
      enableHistory,
    }),
    EmojiExtension,
    CustomQuoteExtension,
    CustomHorizontalRule,
    CustomKeymap,
    ListKeymap,
    CustomLinkExtension,
    CustomTypographyExtension,
    Underline,
    TextStyle,
    CustomTaskListExtension.configure({
      HTMLAttributes: {
        class: "not-prose pl-2 space-y-2",
      },
    }),
    CustomTaskItemExtension.configure({
      HTMLAttributes: {
        class: "relative",
      },
      nested: true,
    }),
    CustomCodeBlockExtension,
    CustomCodeInlineExtension,
    StoredHTMLExtension(),
    AttributeTypesExtension,
    LineBreakExtension,
    CompositionExtension,
    PanelMarksExtension,
    BrowserCaretExtension,
    PastedItemsExtension,
    BlockControlsExtension,
    MarkdownPasteExtension.configure({
      // in pasted plain text, <T> or <project-id> is text; as a tag the schema would drop it
      html: false,
      breaks: true,
    }),
    Table,
    TableHeader,
    TableCell,
    TableRow,
    CustomMentionExtension(mentionHandler),
    CustomPlaceholderExtension({ placeholder, showPlaceholderOnEmpty }),
    CustomColorExtension,
    InlineTagExtension,
    CustomTextAlignExtension,
    CustomCalloutExtension,
    // behind the tables: before the plugin of prosemirror-tables, which has the caret go no further than to their last cell
    LeaveBlockExtension,
    UtilityExtension({
      disabledExtensions,
      images,
      getEditorMetaData,
    }),
  ];

  if (!disabledExtensions.includes("image")) {
    extensions.push(
      ImageExtension(),
      CustomImageExtension({
        images,
        isEditable: editable,
      })
    );
  }

  return extensions;
};
