/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Extension } from "@tiptap/core";
import type { Editor } from "@tiptap/core";
import { Suggestion } from "@tiptap/suggestion";
import type { SuggestionOptions } from "@tiptap/suggestion";
// constants
import { CORE_EXTENSIONS } from "@/constants/extension";
// helpers
import { suggestionDropdown } from "@/helpers/suggestion-dropdown";
// types
import type { IEditorProps } from "@/types";
// components
import { getSlashCommandFilteredSections } from "./command-items-list";
import { SlashCommandsMenu } from "./command-menu";

type SlashCommandOptions = {
  suggestion: Omit<SuggestionOptions, "editor">;
};

const Command = Extension.create<SlashCommandOptions>({
  name: CORE_EXTENSIONS.SLASH_COMMANDS,
  addOptions() {
    return {
      suggestion: {
        char: "/",
        command: ({ editor, range, props }) => {
          props.command({ editor, range });
        },
        allow({ editor }: { editor: Editor }) {
          const { selection } = editor.state;
          const parentNode = selection.$from.node(selection.$from.depth);
          const blockType = parentNode.type.name;

          if (blockType === CORE_EXTENSIONS.CODE_BLOCK) {
            return false;
          }

          return true;
        },
      },
    };
  },
  addProseMirrorPlugins() {
    return [
      Suggestion({
        editor: this.editor,
        render: suggestionDropdown({ extension: CORE_EXTENSIONS.SLASH_COMMANDS, List: SlashCommandsMenu }),
        ...this.options.suggestion,
      }),
    ];
  },
});

export type TExtensionProps = Pick<IEditorProps, "disabledExtensions">;

export function SlashCommands(props: TExtensionProps) {
  return Command.configure({
    suggestion: {
      items: ({ editor, query }) =>
        getSlashCommandFilteredSections({
          disabledExtensions:
            editor.isEditable &&
            editor.storage.imageComponent?.images?.write &&
            !editor.storage.imageComponent.images.signal.aborted
              ? props.disabledExtensions
              : [...props.disabledExtensions, "image"],
        })({ query }),
    },
  });
}
