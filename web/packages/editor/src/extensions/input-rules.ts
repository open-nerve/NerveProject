/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { getTextContentFromNodes, InputRule } from "@tiptap/core";
import type { Editor } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
// constants
import { CORE_EXTENSIONS } from "@/constants/extension";

/** The text in a part of a paragraph, one character for each position: \uFFFC is a mention, or another node without text. */
export const textByPosition = (paragraph: Node, from: number, to: number) =>
  paragraph.textBetween(from, to, undefined, ({ type }) =>
    type.name === CORE_EXTENSIONS.HARD_BREAK ? "\n" : "\uFFFC"
  );

/**
 * Input rules that find what they are to change by position. TipTap gives a rule the text before the caret, and counts
 * back by the length of what it matched. In that text a mention is the name it shows, which is longer than the one
 * position it takes: the rule would change what is in front of the match, and take the end of a name for typed text.
 */
export const rulesByPosition = (editor: Editor, rules: InputRule[]) =>
  rules.map(
    ({ find, handler }) =>
      new InputRule({
        find: (text) => {
          const { parent, parentOffset } = editor.state.selection.$from;
          const shown = getTextContentFromNodes(editor.state.selection.$from);
          // Text can also be put in place of other text, as a spelling is corrected. That is no typing.
          if (!text.startsWith(shown)) return null;
          const typed = textByPosition(parent, 0, parentOffset) + text.slice(shown.length);
          if (typeof find === "function") return find(typed);
          const match = find.exec(typed);
          return (
            match && { index: match.index, text: match[0], replaceWith: match.length > 1 ? match.at(-1) : undefined }
          );
        },
        handler,
      })
  );
