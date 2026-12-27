/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { escapeForRegEx, InputRule, mergeAttributes, Node, PasteRule } from "@tiptap/core";
import type { Range } from "@tiptap/core";
import type { EmojiItem } from "./data";
import { emojis, shortcodeToEmoji } from "./data";
import type { NodeType } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import type { Transaction } from "@tiptap/pm/state";
import type { SuggestionOptions } from "@tiptap/suggestion";
import { Suggestion } from "@tiptap/suggestion";
// extensions
import { isInCode } from "@/extensions/code-inline/in-code";
import { rulesByPosition } from "@/extensions/input-rules";
// helpers
import { customFindSuggestionMatch } from "@/helpers/find-suggestion-match";

export interface ExtendedEmojiStorage {
  emojis: EmojiItem[];
  forceOpen: boolean;
}

export type EmojiOptions = {
  HTMLAttributes: Record<string, unknown>;
  emojis: EmojiItem[];
  enableEmoticons: boolean;
  suggestion: Omit<SuggestionOptions, "editor">;
};

const EmojiSuggestionPluginKey = new PluginKey("emojiSuggestion");

const inputRegex = /:([a-zA-Z0-9_+-]+):$/;

const pasteRegex = /:([a-zA-Z0-9_+-]+):/g;

/** Puts an emoji in place of what stands for it, in the link, the bold text and whatever else that is in. */
const putEmoji = (tr: Transaction, { from, to }: Range, type: NodeType, name: string) => {
  const node = type.create({ name }, null, tr.doc.nodeAt(from)!.marks);
  tr.replaceWith(from, to, node);
  return node;
};

export const Emoji = Node.create<EmojiOptions, ExtendedEmojiStorage>({
  name: "emoji",

  inline: true,

  group: "inline",

  selectable: false,

  // An open list has the arrows before the tables and callouts that the caret is in, as that of the mentions has.
  priority: 101,

  addOptions() {
    return {
      HTMLAttributes: {},
      emojis,
      enableEmoticons: false,
      suggestion: {
        char: ":",
        pluginKey: EmojiSuggestionPluginKey,
        command: ({ editor, range, props }) => {
          // increase range.to by one when the next node is of type "text"
          // and starts with a space character
          const nodeAfter = editor.view.state.selection.$to.nodeAfter;
          const overrideSpace = nodeAfter?.text?.startsWith(" ");

          if (overrideSpace) {
            range.to += 1;
          }

          editor
            .chain()
            .focus()
            .command(({ tr, state: { schema } }) => {
              const node = putEmoji(tr, range, schema.nodes[this.name], props.name);
              const end = range.from + node.nodeSize;
              tr.insert(end, schema.text(" ", node.marks));
              tr.setSelection(TextSelection.create(tr.doc, end + 1));
              return true;
            })
            .run();
        },
        allow: ({ state, range }) => {
          const $from = state.doc.resolve(range.from);
          const type = state.schema.nodes[this.name];
          const allow = !!$from.parent.type.contentMatch.matchType(type);

          return allow;
        },
      },
    };
  },

  addStorage() {
    return {
      emojis: this.options.emojis,
      forceOpen: false,
    };
  },

  addAttributes() {
    return {
      name: {
        default: null,
        parseHTML: (element) => element.dataset.name,
        renderHTML: (attributes) => ({
          "data-name": attributes.name,
        }),
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: `span[data-type="${this.name}"]`,
      },
    ];
  },

  renderHTML({ HTMLAttributes, node }) {
    const emojiItem = shortcodeToEmoji(node.attrs.name, this.options.emojis);
    const attributes = mergeAttributes(HTMLAttributes, this.options.HTMLAttributes, { "data-type": this.name });

    if (!emojiItem) {
      return ["span", attributes, `:${node.attrs.name}:`];
    }

    return ["span", attributes, emojiItem.emoji || `:${emojiItem.shortcodes[0]}:`];
  },

  renderText({ node }) {
    const emojiItem = shortcodeToEmoji(node.attrs.name, this.options.emojis);

    return emojiItem?.emoji || `:${node.attrs.name}:`;
  },

  addInputRules() {
    const inputRules = [
      new InputRule({
        find: inputRegex,
        handler: ({ state: { tr }, range, match }) => {
          const name = match[1];
          if (shortcodeToEmoji(name, this.options.emojis)) putEmoji(tr, range, this.type, name);
        },
      }),
    ];

    if (this.options.enableEmoticons) {
      // get the list of supported emoticons
      const emoticons = this.options.emojis.flatMap((item) => item.emoticons ?? []).filter(Boolean);

      const emoticonRegex = new RegExp(`(?:^|\\s)(${emoticons.map((item) => escapeForRegEx(item)).join("|")}) $`);

      inputRules.push(
        new InputRule({
          find: emoticonRegex,
          handler: ({ state: { tr }, range, match }) => {
            const { name } = this.options.emojis.find((item) => item.emoticons.includes(match[1]))!;
            // the space that was typed to end it
            tr.insertText(" ", range.to);
            putEmoji(tr, { from: range.to - match[1].length, to: range.to }, this.type, name);
          },
        })
      );
    }

    return rulesByPosition(this.editor, inputRules);
  },

  addPasteRules() {
    return [
      new PasteRule({
        find: pasteRegex,
        handler: ({ state: { doc, tr }, range, match }) => {
          const name = match[1];
          if (!shortcodeToEmoji(name, this.options.emojis) || isInCode(doc, range.from, range.to)) return;
          putEmoji(tr, range, this.type, name);
        },
      }),
    ];
  },

  addProseMirrorPlugins() {
    const isTouchDevice = !!this.editor.storage.utility.isTouchDevice;
    if (isTouchDevice) {
      return [];
    }
    return [
      Suggestion({
        editor: this.editor,
        findSuggestionMatch: customFindSuggestionMatch,
        ...this.options.suggestion,
      }),

      new Plugin({
        key: new PluginKey("emoji"),
        props: {
          // double click to select emoji doesn’t work by default
          // that’s why we simulate this behavior
          handleDoubleClickOn: (_view, pos, node) => {
            if (node.type !== this.type) {
              return false;
            }

            const from = pos;
            const to = from + node.nodeSize;

            this.editor.commands.setTextSelection({
              from,
              to,
            });

            return true;
          },
        },
      }),
    ];
  },
});
