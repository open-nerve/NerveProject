/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { InputRule, Mark, markInputRule, markPasteRule, mergeAttributes } from "@tiptap/core";
import type { Mark as ProseMirrorMark } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
// constants
import { CORE_EXTENSIONS } from "@/constants/extension";

type InlineCodeOptions = {
  HTMLAttributes: Record<string, unknown>;
};

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    [CORE_EXTENSIONS.CODE_INLINE]: {
      /**
       * Set a code mark
       */
      setCode: () => ReturnType;
      /**
       * Toggle inline code
       */
      toggleCode: () => ReturnType;
      /**
       * Unset a code mark
       */
      unsetCode: () => ReturnType;
    };
  }
}

const inputRegex = /(?:^|\s)((?:`)((?:[^`]+))(?:`))$/;
const pasteRegex = /(?:^|\s)((?:`)((?:[^`]+))(?:`))/g;

export const CustomCodeInlineExtension = Mark.create<InlineCodeOptions>({
  name: CORE_EXTENSIONS.CODE_INLINE,

  addOptions() {
    return {
      HTMLAttributes: {
        class:
          "rounded-sm bg-layer-3 px-[6px] py-[1.5px] font-code font-medium text-(--extended-color-orange-600) border-[0.5px] border-subtle",
        spellcheck: "false",
      },
    };
  },

  code: true,

  exitable: true,

  parseHTML() {
    return [{ tag: "code" }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["code", mergeAttributes(this.options.HTMLAttributes, HTMLAttributes), 0];
  },

  addCommands() {
    return {
      setCode:
        () =>
        ({ commands }) =>
          commands.setMark(this.name),
      toggleCode:
        () =>
        ({ commands }) =>
          commands.toggleMark(this.name),
      unsetCode:
        () =>
        ({ commands }) =>
          commands.unsetMark(this.name),
    };
  },

  addKeyboardShortcuts() {
    return {
      "Mod-e": () => this.editor.commands.toggleCode(),
    };
  },

  addInputRules() {
    const { find, handler } = markInputRule({
      find: inputRegex,
      type: this.type,
    });
    return [
      new InputRule({
        find,
        // What is typed between backticks is code as it is: an address that became a link meanwhile is none in it. A mark
        // of the opening backtick itself is one the code is typed in, and stays.
        handler: (props) => {
          const { state, range, match } = props;
          const from = range.from + match[0].indexOf("`");
          const around = state.doc.nodeAt(from)?.marks ?? [];
          state.tr.removeMark(from, range.to);
          for (const mark of around) state.tr.addMark(from, range.to, mark);
          return handler(props);
        },
      }),
    ];
  },

  addPasteRules() {
    return [
      markPasteRule({
        find: pasteRegex,
        type: this.type,
      }),
    ];
  },

  addProseMirrorPlugins() {
    const { type } = this;
    return [
      new Plugin({
        key: new PluginKey("codeEnd"),
        // What closes another mark, as the last ** of **`x`**, is typed after the code, not in it. The mark's input
        // rule takes it out, which leaves the caret at the end of the code, where the next character would be code.
        appendTransaction: (transactions, _before, { plugins, selection, storedMarks, tr }) => {
          const byRule = plugins.some(
            (plugin) => plugin.spec.isInputRules && transactions.some((transaction) => transaction.getMeta(plugin))
          );
          const isCode = (marks: readonly ProseMirrorMark[] | null | undefined) => !!marks && !!type.isInSet(marks);
          return byRule && isCode(storedMarks) && isCode(selection.$head.nodeBefore?.marks)
            ? tr.removeStoredMark(type)
            : null;
        },
      }),
    ];
  },
});
