/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { ComponentType, SVGProps } from "react";
import {
  AlignCenterOutline,
  AlignLeftOutline,
  AlignRightOutline,
  BoldOutline,
  CodeOutline,
  ImageOutline,
  ItalicOutline,
  ListOutline,
  NumberedListOutline,
  QuoteOutline,
  StrikethroughOutline,
  ToDoOutline,
  UnderlineOutline,
} from "@makeplane/propel/icons";
import type { EditorColor, TCommandExtraProps, TEditorCommands } from "@/types";

// Utility type to enforce the necessary extra props or make extraProps optional
type ExtraPropsForCommand<T extends TEditorCommands> = T extends keyof TCommandExtraProps
  ? TCommandExtraProps[T]
  : object; // Default to empty object for commands without extra props

export type ToolbarMenuItem<T extends TEditorCommands = TEditorCommands> = {
  itemKey: T;
  renderKey: string;
  i18n_name: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  shortcut?: string[];
  extraProps?: ExtraPropsForCommand<T>;
};

const TEXT_ALIGNMENT_ITEMS: ToolbarMenuItem<"text-align">[] = [
  {
    itemKey: "text-align",
    renderKey: "text-align-left",
    i18n_name: "editor.align.left",
    icon: AlignLeftOutline,
    shortcut: ["Cmd", "Shift", "L"],
    extraProps: {
      alignment: "left",
    },
  },
  {
    itemKey: "text-align",
    renderKey: "text-align-center",
    i18n_name: "editor.align.center",
    icon: AlignCenterOutline,
    shortcut: ["Cmd", "Shift", "E"],
    extraProps: {
      alignment: "center",
    },
  },
  {
    itemKey: "text-align",
    renderKey: "text-align-right",
    i18n_name: "editor.align.right",
    icon: AlignRightOutline,
    shortcut: ["Cmd", "Shift", "R"],
    extraProps: {
      alignment: "right",
    },
  },
];

const BASIC_MARK_ITEMS: ToolbarMenuItem<"bold" | "italic" | "underline" | "strikethrough">[] = [
  {
    itemKey: "bold",
    renderKey: "bold",
    i18n_name: "editor.marks.bold",
    icon: BoldOutline,
    shortcut: ["Cmd", "B"],
  },
  {
    itemKey: "italic",
    renderKey: "italic",
    i18n_name: "editor.marks.italic",
    icon: ItalicOutline,
    shortcut: ["Cmd", "I"],
  },
  {
    itemKey: "underline",
    renderKey: "underline",
    i18n_name: "editor.marks.underline",
    icon: UnderlineOutline,
    shortcut: ["Cmd", "U"],
  },
  {
    itemKey: "strikethrough",
    renderKey: "strikethrough",
    i18n_name: "editor.marks.strikethrough",
    icon: StrikethroughOutline,
    shortcut: ["Cmd", "Shift", "S"],
  },
];

const LIST_ITEMS: ToolbarMenuItem<"bulleted-list" | "numbered-list" | "to-do-list">[] = [
  {
    itemKey: "bulleted-list",
    renderKey: "bulleted-list",
    i18n_name: "editor.blocks.bulleted_list",
    icon: ListOutline,
    shortcut: ["Cmd", "Shift", "7"],
  },
  {
    itemKey: "numbered-list",
    renderKey: "numbered-list",
    i18n_name: "editor.blocks.numbered_list",
    icon: NumberedListOutline,
    shortcut: ["Cmd", "Shift", "8"],
  },
  {
    itemKey: "to-do-list",
    renderKey: "to-do-list",
    i18n_name: "editor.blocks.to_do_list",
    icon: ToDoOutline,
    shortcut: ["Cmd", "Shift", "9"],
  },
];

const USER_ACTION_ITEMS: ToolbarMenuItem<"quote" | "code">[] = [
  { itemKey: "quote", renderKey: "quote", i18n_name: "editor.blocks.quote", icon: QuoteOutline },
  { itemKey: "code", renderKey: "code", i18n_name: "editor.blocks.code", icon: CodeOutline },
];

const IMAGE_ITEM: ToolbarMenuItem<"image"> = {
  itemKey: "image",
  renderKey: "image",
  i18n_name: "editor.blocks.image",
  icon: ImageOutline,
};

export const TOOLBAR_ITEMS: {
  [key: string]: ToolbarMenuItem[];
} = {
  basic: BASIC_MARK_ITEMS,
  alignment: TEXT_ALIGNMENT_ITEMS,
  list: LIST_ITEMS,
  userAction: USER_ACTION_ITEMS,
  complex: [IMAGE_ITEM],
};

/** What a heading of each level is called, in the menus and as long as it is empty. */
export const HEADING_NAMES = {
  1: "editor.blocks.h1",
  2: "editor.blocks.h2",
  3: "editor.blocks.h3",
  4: "editor.blocks.h4",
  5: "editor.blocks.h5",
  6: "editor.blocks.h6",
};

export const COLORS_LIST: {
  key: EditorColor;
  i18n_label: string;
  textColor: string;
  backgroundColor: string;
}[] = [
  {
    key: "gray",
    i18n_label: "editor.colors.gray",
    textColor: "var(--editor-colors-gray-text)",
    backgroundColor: "var(--editor-colors-gray-background)",
  },
  {
    key: "peach",
    i18n_label: "editor.colors.peach",
    textColor: "var(--editor-colors-peach-text)",
    backgroundColor: "var(--editor-colors-peach-background)",
  },
  {
    key: "pink",
    i18n_label: "editor.colors.pink",
    textColor: "var(--editor-colors-pink-text)",
    backgroundColor: "var(--editor-colors-pink-background)",
  },
  {
    key: "orange",
    i18n_label: "editor.colors.orange",
    textColor: "var(--editor-colors-orange-text)",
    backgroundColor: "var(--editor-colors-orange-background)",
  },
  {
    key: "green",
    i18n_label: "editor.colors.green",
    textColor: "var(--editor-colors-green-text)",
    backgroundColor: "var(--editor-colors-green-background)",
  },
  {
    key: "light-blue",
    i18n_label: "editor.colors.light_blue",
    textColor: "var(--editor-colors-light-blue-text)",
    backgroundColor: "var(--editor-colors-light-blue-background)",
  },
  {
    key: "dark-blue",
    i18n_label: "editor.colors.dark_blue",
    textColor: "var(--editor-colors-dark-blue-text)",
    backgroundColor: "var(--editor-colors-dark-blue-background)",
  },
  {
    key: "purple",
    i18n_label: "editor.colors.purple",
    textColor: "var(--editor-colors-purple-text)",
    backgroundColor: "var(--editor-colors-purple-background)",
  },
];
