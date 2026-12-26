/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { InputRule, Mark, markPasteRule, mergeAttributes } from "@tiptap/core";
// constants
import { CORE_EXTENSIONS } from "@/constants/extension";
// local imports
import { codeCaret } from "./code-caret";
import { isInCode } from "./in-code";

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

const inputRegex = /`([^`]+)`$/;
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
    const { type } = this;
    return [
      new InputRule({
        find: inputRegex,
        // What is typed between backticks is code as it is: an address that became a link meanwhile is none in it. The
        // marks that both backticks are typed in are those the code is typed in.
        handler: ({ state }) => {
          const { doc, selection, storedMarks, tr } = state;
          const { $from, to } = selection;
          // Read here, not taken from the rule: that reads a mention as its name, which is longer and may hold a backtick.
          const before = $from.parent.textBetween(0, $from.parentOffset, undefined, "\uFFFC");
          // The closing one is typed now, unless an input method has put it in the document.
          const end = before.endsWith("`") ? before.length - 1 : before.length;
          const index = before.lastIndexOf("`", end - 1);
          const [opening, closing] = [$from.start() + index, $from.start() + end];
          // Not around code, nor right after it, which would make the two one.
          if (index < 0 || isInCode(doc, opening - 1, to)) return null;
          const typedIn = storedMarks ?? $from.marks();
          const around = doc.nodeAt(opening)!.marks.filter((mark) => mark.isInSet(typedIn));
          tr.delete(closing, to).removeMark(opening, closing);
          for (const mark of [...around, type.create()]) tr.addMark(opening, closing, mark);
          tr.delete(opening, opening + 1).removeStoredMark(type);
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
    return [codeCaret(this.type)];
  },
});
