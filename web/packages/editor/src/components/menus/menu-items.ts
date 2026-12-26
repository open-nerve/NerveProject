/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { Editor } from "@tiptap/react";
import {
  BoldOutline,
  CheckSquareOutline,
  CodeOutline,
  H1Outline,
  H2Outline,
  H3Outline,
  H4Outline,
  H5Outline,
  H6Outline,
  ItalicOutline,
  ListOutline,
  NumberedListOutline,
  QuoteOutline,
  StrikethroughOutline,
  TextOutline,
  UnderlineOutline,
} from "@makeplane/propel/icons";
import type { ComponentType, SVGProps } from "react";
// constants
import { HEADING_NAMES } from "@/constants/common";
import { CORE_EXTENSIONS } from "@/constants/extension";
// helpers
import {
  insertHorizontalRule,
  insertImage,
  insertTableCommand,
  setLinkEditor,
  setText,
  setTextAlign,
  toggleBackgroundColor,
  toggleBlockquote,
  toggleBold,
  toggleBulletList,
  toggleCodeBlock,
  toggleHeading,
  toggleItalic,
  toggleOrderedList,
  toggleStrike,
  toggleTaskList,
  toggleTextColor,
  toggleUnderline,
  unsetLinkEditor,
} from "@/helpers/editor-commands";
// types
import type { TCommandWithProps, TEditorCommands } from "@/types";
type isActiveFunction<T extends TEditorCommands> = (params?: TCommandWithProps<T>) => boolean;
type commandFunction<T extends TEditorCommands> = (params?: TCommandWithProps<T>) => void;

type EditorCommand<T extends TEditorCommands> = {
  key: T;
  command: commandFunction<T>;
  isActive: isActiveFunction<T>;
};

/** A command that a menu shows by itself. */
export type EditorMenuItem<T extends TEditorCommands> = EditorCommand<T> & {
  i18n_name: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
};

export const TextItem = (editor: Editor): EditorMenuItem<"text"> => ({
  key: "text",
  i18n_name: "editor.blocks.text",
  isActive: () => editor.isActive(CORE_EXTENSIONS.PARAGRAPH),
  command: () => setText(editor),
  icon: TextOutline,
});

type SupportedHeadingLevels = Extract<TEditorCommands, "h1" | "h2" | "h3" | "h4" | "h5" | "h6">;

const HeadingItem = <T extends SupportedHeadingLevels>(
  editor: Editor,
  level: keyof typeof HEADING_NAMES,
  key: T,
  icon: ComponentType<SVGProps<SVGSVGElement>>
): EditorMenuItem<T> => ({
  key,
  i18n_name: HEADING_NAMES[level],
  isActive: () => editor.isActive(CORE_EXTENSIONS.HEADING, { level }),
  command: () => toggleHeading(editor, level),
  icon,
});

export const HeadingOneItem = (editor: Editor): EditorMenuItem<"h1"> => HeadingItem(editor, 1, "h1", H1Outline);

export const HeadingTwoItem = (editor: Editor): EditorMenuItem<"h2"> => HeadingItem(editor, 2, "h2", H2Outline);

export const HeadingThreeItem = (editor: Editor): EditorMenuItem<"h3"> => HeadingItem(editor, 3, "h3", H3Outline);

export const HeadingFourItem = (editor: Editor): EditorMenuItem<"h4"> => HeadingItem(editor, 4, "h4", H4Outline);

export const HeadingFiveItem = (editor: Editor): EditorMenuItem<"h5"> => HeadingItem(editor, 5, "h5", H5Outline);

export const HeadingSixItem = (editor: Editor): EditorMenuItem<"h6"> => HeadingItem(editor, 6, "h6", H6Outline);

export const BoldItem = (editor: Editor): EditorMenuItem<"bold"> => ({
  key: "bold",
  i18n_name: "editor.marks.bold",
  isActive: () => editor?.isActive(CORE_EXTENSIONS.BOLD),
  command: () => toggleBold(editor),
  icon: BoldOutline,
});

export const ItalicItem = (editor: Editor): EditorMenuItem<"italic"> => ({
  key: "italic",
  i18n_name: "editor.marks.italic",
  isActive: () => editor?.isActive(CORE_EXTENSIONS.ITALIC),
  command: () => toggleItalic(editor),
  icon: ItalicOutline,
});

export const UnderLineItem = (editor: Editor): EditorMenuItem<"underline"> => ({
  key: "underline",
  i18n_name: "editor.marks.underline",
  isActive: () => editor?.isActive(CORE_EXTENSIONS.UNDERLINE),
  command: () => toggleUnderline(editor),
  icon: UnderlineOutline,
});

export const StrikeThroughItem = (editor: Editor): EditorMenuItem<"strikethrough"> => ({
  key: "strikethrough",
  i18n_name: "editor.marks.strikethrough",
  isActive: () => editor?.isActive(CORE_EXTENSIONS.STRIKETHROUGH),
  command: () => toggleStrike(editor),
  icon: StrikethroughOutline,
});

export const BulletListItem = (editor: Editor): EditorMenuItem<"bulleted-list"> => ({
  key: "bulleted-list",
  i18n_name: "editor.blocks.bulleted_list",
  isActive: () => editor?.isActive(CORE_EXTENSIONS.BULLET_LIST),
  command: () => toggleBulletList(editor),
  icon: ListOutline,
});

export const NumberedListItem = (editor: Editor): EditorMenuItem<"numbered-list"> => ({
  key: "numbered-list",
  i18n_name: "editor.blocks.numbered_list",
  isActive: () => editor?.isActive(CORE_EXTENSIONS.ORDERED_LIST),
  command: () => toggleOrderedList(editor),
  icon: NumberedListOutline,
});

export const TodoListItem = (editor: Editor): EditorMenuItem<"to-do-list"> => ({
  key: "to-do-list",
  i18n_name: "editor.blocks.to_do_list",
  isActive: () => editor.isActive(CORE_EXTENSIONS.TASK_ITEM),
  command: () => toggleTaskList(editor),
  icon: CheckSquareOutline,
});

export const QuoteItem = (editor: Editor): EditorMenuItem<"quote"> => ({
  key: "quote",
  i18n_name: "editor.blocks.quote",
  isActive: () => editor?.isActive(CORE_EXTENSIONS.BLOCKQUOTE),
  command: () => toggleBlockquote(editor),
  icon: QuoteOutline,
});

export const CodeItem = (editor: Editor): EditorMenuItem<"code"> => ({
  key: "code",
  i18n_name: "editor.blocks.code",
  isActive: () => editor?.isActive(CORE_EXTENSIONS.CODE_INLINE) || editor?.isActive(CORE_EXTENSIONS.CODE_BLOCK),
  command: () => toggleCodeBlock(editor),
  icon: CodeOutline,
});

const TableItem = (editor: Editor): EditorCommand<"table"> => ({
  key: "table",
  isActive: () => editor?.isActive(CORE_EXTENSIONS.TABLE),
  command: () => insertTableCommand(editor),
});

const ImageItem = (editor: Editor): EditorCommand<"image"> => ({
  key: "image",
  isActive: () => editor?.isActive(CORE_EXTENSIONS.IMAGE) || editor?.isActive(CORE_EXTENSIONS.CUSTOM_IMAGE),
  command: () => insertImage({ editor, event: "insert", pos: editor.state.selection.from }),
});

const HorizontalRuleItem = (editor: Editor): EditorCommand<"divider"> =>
  ({
    key: "divider",
    isActive: () => editor?.isActive(CORE_EXTENSIONS.HORIZONTAL_RULE),
    command: () => insertHorizontalRule(editor),
  }) as const;

const LinkItem = (editor: Editor): EditorCommand<"link"> =>
  ({
    key: "link",
    isActive: () => editor?.isActive("link"),

    command: (props) => {
      if (!props) return;
      if (props.url) setLinkEditor(editor, props.url, props.text);
      else unsetLinkEditor(editor);
    },
  }) as const;

export const TextColorItem = (editor: Editor): EditorCommand<"text-color"> => ({
  key: "text-color",
  isActive: (props) => editor.isActive(CORE_EXTENSIONS.CUSTOM_COLOR, { color: props?.color }),
  command: (props) => {
    if (!props) return;
    toggleTextColor(props.color, editor);
  },
});

export const BackgroundColorItem = (editor: Editor): EditorCommand<"background-color"> => ({
  key: "background-color",
  isActive: (props) => editor.isActive(CORE_EXTENSIONS.CUSTOM_COLOR, { backgroundColor: props?.color }),
  command: (props) => {
    if (!props) return;
    toggleBackgroundColor(props.color, editor);
  },
});

export const TextAlignItem = (editor: Editor): EditorCommand<"text-align"> => ({
  key: "text-align",
  isActive: (props) => editor.isActive({ textAlign: props?.alignment }),
  command: (props) => {
    if (!props) return;
    setTextAlign(props.alignment, editor);
  },
});

export const getEditorMenuItems = (editor: Editor | null): EditorCommand<TEditorCommands>[] => {
  if (!editor) return [];

  return [
    TextItem(editor),
    HeadingOneItem(editor),
    HeadingTwoItem(editor),
    HeadingThreeItem(editor),
    HeadingFourItem(editor),
    HeadingFiveItem(editor),
    HeadingSixItem(editor),
    BoldItem(editor),
    ItalicItem(editor),
    UnderLineItem(editor),
    StrikeThroughItem(editor),
    BulletListItem(editor),
    TodoListItem(editor),
    CodeItem(editor),
    NumberedListItem(editor),
    QuoteItem(editor),
    TableItem(editor),
    ...(editor.isEditable &&
    editor.storage.imageComponent?.images?.write &&
    !editor.storage.imageComponent.images.signal.aborted
      ? [ImageItem(editor)]
      : []),
    HorizontalRuleItem(editor),
    LinkItem(editor),
    TextColorItem(editor),
    BackgroundColorItem(editor),
    TextAlignItem(editor),
  ] as EditorCommand<TEditorCommands>[];
};
