/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Smile } from "lucide-react";
import {
  ChatOutline,
  CodeOutline,
  H1Outline,
  H2Outline,
  H3Outline,
  H4Outline,
  H5Outline,
  H6Outline,
  ImageOutline,
  ListOutline,
  MinusSquareOutline,
  NumberedListOutline,
  QuoteOutline,
  TableEditorOutline,
  TextOutline,
  ToDoOutline,
} from "@makeplane/propel/icons";
// nerve imports
import { translate } from "@nerve/i18n";
// constants
import { COLORS_LIST, HEADING_NAMES } from "@/constants/common";
// helpers
import {
  insertTableCommand,
  toggleBlockquote,
  toggleBulletList,
  toggleOrderedList,
  toggleTaskList,
  toggleHeading,
  toggleTextColor,
  toggleBackgroundColor,
  insertImage,
  insertCallout,
  setText,
  openEmojiPicker,
} from "@/helpers/editor-commands";
// types
import type { CommandProps, ISlashCommandItem, TSlashCommandSectionKeys } from "@/types";
// local types
import type { TExtensionProps } from "./root";

export type TSlashCommandSection = {
  key: TSlashCommandSectionKeys;
  i18n_title?: string;
  items: ISlashCommandItem[];
};

/**
 * The commands that a query finds, by their words in the page's language and by the English ones: who writes Chinese also
 * types /table, without leaving the English keys.
 */
export const getSlashCommandFilteredSections =
  (args: TExtensionProps) =>
  ({ query }: { query: string }): TSlashCommandSection[] => {
    const { disabledExtensions } = args;
    const SLASH_COMMAND_SECTIONS: TSlashCommandSection[] = [
      {
        key: "general",
        items: [
          {
            key: "text",
            i18n_title: "editor.blocks.text",
            i18n_description: "editor.slash.about.text",
            searchTerms: ["p", "paragraph"],
            icon: <TextOutline className="size-3.5" />,
            command: ({ editor, range }) => setText(editor, range),
          },
          {
            key: "h1",
            i18n_title: HEADING_NAMES[1],
            i18n_description: "editor.slash.about.h1",
            searchTerms: ["h1", "title", "big", "large"],
            icon: <H1Outline className="size-3.5" />,
            command: ({ editor, range }) => toggleHeading(editor, 1, range),
          },
          {
            key: "h2",
            i18n_title: HEADING_NAMES[2],
            i18n_description: "editor.slash.about.h2",
            searchTerms: ["h2", "subtitle", "medium"],
            icon: <H2Outline className="size-3.5" />,
            command: ({ editor, range }) => toggleHeading(editor, 2, range),
          },
          {
            key: "h3",
            i18n_title: HEADING_NAMES[3],
            i18n_description: "editor.slash.about.small_heading",
            searchTerms: ["h3", "subtitle", "small"],
            icon: <H3Outline className="size-3.5" />,
            command: ({ editor, range }) => toggleHeading(editor, 3, range),
          },
          {
            key: "h4",
            i18n_title: HEADING_NAMES[4],
            i18n_description: "editor.slash.about.small_heading",
            searchTerms: ["h4", "subtitle", "small"],
            icon: <H4Outline className="size-3.5" />,
            command: ({ editor, range }) => toggleHeading(editor, 4, range),
          },
          {
            key: "h5",
            i18n_title: HEADING_NAMES[5],
            i18n_description: "editor.slash.about.small_heading",
            searchTerms: ["h5", "subtitle", "small"],
            icon: <H5Outline className="size-3.5" />,
            command: ({ editor, range }) => toggleHeading(editor, 5, range),
          },
          {
            key: "h6",
            i18n_title: HEADING_NAMES[6],
            i18n_description: "editor.slash.about.small_heading",
            searchTerms: ["h6", "subtitle", "small"],
            icon: <H6Outline className="size-3.5" />,
            command: ({ editor, range }) => toggleHeading(editor, 6, range),
          },

          {
            key: "numbered-list",
            i18n_title: "editor.blocks.numbered_list",
            i18n_description: "editor.slash.about.numbered_list",
            searchTerms: ["ordered"],
            icon: <NumberedListOutline className="size-3.5" />,
            command: ({ editor, range }) => toggleOrderedList(editor, range),
          },
          {
            key: "bulleted-list",
            i18n_title: "editor.blocks.bulleted_list",
            i18n_description: "editor.slash.about.bulleted_list",
            searchTerms: ["unordered", "point"],
            icon: <ListOutline className="size-3.5" />,
            command: ({ editor, range }) => toggleBulletList(editor, range),
          },
          {
            key: "to-do-list",
            i18n_title: "editor.blocks.to_do_list",
            i18n_description: "editor.slash.about.to_do_list",
            searchTerms: ["todo", "task", "list", "check", "checkbox"],
            icon: <ToDoOutline className="size-3.5" />,
            command: ({ editor, range }) => toggleTaskList(editor, range),
          },
          {
            key: "table",
            i18n_title: "editor.blocks.table",
            i18n_description: "editor.slash.about.table",
            searchTerms: ["table", "cell", "db", "data", "tabular"],
            icon: <TableEditorOutline className="size-3.5" />,
            command: ({ editor, range }) => insertTableCommand(editor, range),
          },
          {
            key: "quote",
            i18n_title: "editor.blocks.quote",
            i18n_description: "editor.slash.about.quote",
            searchTerms: ["blockquote"],
            icon: <QuoteOutline className="size-3.5" />,
            command: ({ editor, range }) => toggleBlockquote(editor, range),
          },
          {
            key: "code",
            i18n_title: "editor.blocks.code",
            i18n_description: "editor.slash.about.code",
            searchTerms: ["codeblock"],
            icon: <CodeOutline className="size-3.5" />,
            command: ({ editor, range }) => editor.chain().focus().deleteRange(range).toggleCodeBlock().run(),
          },
          ...(disabledExtensions.includes("image")
            ? []
            : [
                {
                  key: "image",
                  i18n_title: "editor.blocks.image",
                  icon: <ImageOutline className="size-3.5" />,
                  i18n_description: "editor.slash.about.image",
                  searchTerms: ["img", "photo", "picture", "media", "upload"],
                  command: ({ editor, range }: CommandProps) => insertImage({ editor, event: "insert", range }),
                } satisfies ISlashCommandItem,
              ]),
          {
            key: "callout",
            i18n_title: "editor.blocks.callout",
            icon: <ChatOutline className="size-3.5" />,
            i18n_description: "editor.slash.about.callout",
            searchTerms: ["callout", "comment", "message", "info", "alert"],
            command: ({ editor, range }: CommandProps) => insertCallout(editor, range),
          },
          {
            key: "divider",
            i18n_title: "editor.blocks.divider",
            i18n_description: "editor.slash.about.divider",
            searchTerms: ["line", "divider", "horizontal", "rule", "separate"],
            icon: <MinusSquareOutline className="size-3.5" />,
            command: ({ editor, range }) => editor.chain().focus().deleteRange(range).setHorizontalRule().run(),
          },
          {
            key: "emoji",
            i18n_title: "editor.blocks.emoji",
            i18n_description: "editor.slash.about.emoji",
            searchTerms: ["emoji", "icons", "reaction", "emoticon", "emotags"],
            icon: <Smile className="size-3.5" />,
            command: ({ editor, range }) => {
              openEmojiPicker(editor, range);
            },
          },
        ],
      },
      {
        key: "text-colors",
        i18n_title: "editor.slash.colors",
        items: [
          {
            key: "text-color-default",
            i18n_title: "editor.slash.default",
            i18n_description: "editor.slash.about.text_color",
            searchTerms: ["color", "text", "default"],
            icon: <TextOutline className="size-3.5 text-primary" />,
            command: ({ editor, range }) => toggleTextColor(undefined, editor, range),
          },
          ...COLORS_LIST.map(
            (color) =>
              ({
                key: `text-color-${color.key}`,
                i18n_title: color.i18n_label,
                i18n_description: "editor.slash.about.text_color",
                searchTerms: ["color", "text"],
                icon: (
                  <TextOutline
                    className="size-3.5"
                    style={{
                      color: color.textColor,
                    }}
                  />
                ),

                command: ({ editor, range }) => toggleTextColor(color.key, editor, range),
              }) as ISlashCommandItem
          ),
        ],
      },
      {
        key: "background-colors",
        i18n_title: "editor.color_menu.background",
        items: [
          {
            key: "background-color-default",
            i18n_title: "editor.slash.default_background",
            i18n_description: "editor.slash.about.background_color",
            searchTerms: ["color", "bg", "background", "default"],
            icon: <TextOutline className="size-3.5" />,
            iconContainerStyle: {
              borderRadius: "4px",
              backgroundColor: "var(--background-color-surface-1)",
              border: "1px solid var(--border-color-strong)",
            },
            command: ({ editor, range }) => toggleBackgroundColor(undefined, editor, range),
          },
          ...COLORS_LIST.map(
            (color) =>
              ({
                key: `background-color-${color.key}`,
                i18n_title: color.i18n_label,
                i18n_description: "editor.slash.about.background_color",
                searchTerms: ["color", "bg", "background"],
                icon: <TextOutline className="size-3.5" />,

                iconContainerStyle: {
                  borderRadius: "4px",
                  backgroundColor: color.backgroundColor,
                },

                command: ({ editor, range }) => toggleBackgroundColor(color.key, editor, range),
              }) as ISlashCommandItem
          ),
        ],
      },
    ];

    const lowercaseQuery = query.toLowerCase();
    const isFound = ({ i18n_title, i18n_description, searchTerms }: ISlashCommandItem) =>
      [
        ...[i18n_title, i18n_description].flatMap((key) => [translate(key), translate(key, { lng: "en" })]),
        ...searchTerms,
      ].some((text) => text.toLowerCase().includes(lowercaseQuery));

    return SLASH_COMMAND_SECTIONS.map(({ key, i18n_title, items }) => ({
      key,
      i18n_title,
      items: items.filter(isFound),
    })).filter(({ items }) => items.length !== 0);
  };
