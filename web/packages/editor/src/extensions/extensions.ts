/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { Extensions } from "@tiptap/core";
import type { RefObject } from "react";
import { TextStyle } from "@tiptap/extension-text-style";
import { Underline } from "@tiptap/extension-underline";
// extensions
import {
  CustomCalloutExtension,
  CustomCodeBlockExtension,
  CustomCodeInlineExtension,
  CustomColorExtension,
  CustomHorizontalRule,
  CustomKeymap,
  CustomLinkExtension,
  CustomMentionExtension,
  CustomQuoteExtension,
  CustomTextAlignExtension,
  CustomTypographyExtension,
  ImageExtension,
  ListKeymap,
  Table,
  TableCell,
  TableHeader,
  TableRow,
  UtilityExtension,
} from "@/extensions";
// types
import type { IEditorProps } from "@/types";
// local imports
import { AttributeTypesExtension } from "./attribute-types";
import { CompositionExtension } from "./composition";
import { CustomImageExtension } from "./custom-image/extension";
import { EmojiExtension } from "./emoji/extension";
import { InlineTagExtension } from "./inline-tag";
import { LeaveBlockExtension } from "./leave-block";
import { LineBreakExtension } from "./line-breaks";
import { MarkdownPasteExtension } from "./markdown-paste";
import { PanelMarksExtension } from "./panel-marks";
import { CustomPlaceholderExtension } from "./placeholder";
import { CustomStarterKitExtension } from "./starter-kit";
import { StoredHTMLExtension } from "./stored-html";
import { CustomTaskItemExtension, CustomTaskListExtension } from "./task-list";

type TArguments = Pick<
  IEditorProps,
  | "disabledExtensions"
  | "images"
  | "getEditorMetaData"
  | "isTouchDevice"
  | "mentionHandler"
  | "showPlaceholderOnEmpty"
  | "tabIndex"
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
    isTouchDevice = false,
    mentionHandler,
    placeholder,
    showPlaceholderOnEmpty,
    tabIndex,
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
    ListKeymap({ tabIndex }),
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
      isTouchDevice,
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
