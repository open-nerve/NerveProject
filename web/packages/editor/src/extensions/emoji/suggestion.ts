/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { Editor } from "@tiptap/react";
// constants
import { CORE_EXTENSIONS } from "@/constants/extension";
// helpers
import { suggestionDropdown } from "@/helpers/suggestion-dropdown";
// local imports
import { EmojisListDropdown } from "./components/emojis-list";
import type { EmojiItem } from "./components/emojis-list";
import type { ExtendedEmojiStorage, EmojiOptions } from "./emoji";

const DEFAULT_EMOJIS = ["+1", "-1", "smile", "orange_heart", "eyes"];

export const emojiSuggestion: EmojiOptions["suggestion"] = {
  items: ({ editor, query }: { editor: Editor; query: string }): EmojiItem[] => {
    const { emojis } = editor.storage.emoji as ExtendedEmojiStorage;

    if (query.trim() === "") {
      const defaultEmojis = DEFAULT_EMOJIS.map((name) =>
        emojis.find((emoji) => emoji.shortcodes.includes(name) || emoji.name === name)
      )
        .filter((emoji) => emoji !== undefined)
        .slice(0, 5);
      return defaultEmojis;
    }
    return emojis
      .filter(({ shortcodes, tags }) => {
        const lowerQuery = query.toLowerCase();
        return (
          shortcodes.find((shortcode: string) => shortcode.startsWith(lowerQuery)) ||
          tags.find((tag: string) => tag.startsWith(lowerQuery))
        );
      })
      .slice(0, 5);
  },

  allowSpaces: false,

  render: suggestionDropdown({
    extension: CORE_EXTENSIONS.EMOJI,
    List: EmojisListDropdown,
    getProps: (editor) => ({ forceOpen: (editor.storage.emoji as ExtendedEmojiStorage).forceOpen }),
    onClose: (editor) => {
      (editor.storage.emoji as ExtendedEmojiStorage).forceOpen = false;
    },
  }),
};
