/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { InputRule, type AnyExtension } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { rulesByPosition } from "../input-rules";

/** Whether a range of the document is inline code, all or part of it: whatever it looks like, it is code. */
export const isInCode = (doc: Node, from: number, to: number) => doc.rangeHasMark(from, to, doc.type.schema.marks.code);

/**
 * A mark whose input rules, which take out the characters typed around its text, take none out of inline code: those of
 * `*args` do not begin a text in italics. Only the opening ones can be in code, as no rule runs right after it.
 */
export const withRulesOutsideCode = (mark: AnyExtension): AnyExtension =>
  mark.extend({
    addInputRules() {
      return rulesByPosition(this.editor, this.parent?.() ?? []).map(
        ({ find, handler }) =>
          new InputRule({
            find,
            handler: (props) => {
              const { state, range, match } = props;
              const opening = range.from + match[0].search(/\S/);
              const text = range.from + match[0].indexOf(match.at(-1)!);
              if (isInCode(state.doc, opening, text)) return null;
              const result = handler(props);
              // The closing ones, as the last ** of **`x`**, were typed after the code, not in it. Without them the caret
              // is at the end of the code, where the next character would be code.
              state.tr.removeStoredMark(state.schema.marks.code);
              return result;
            },
          })
      );
    },
  });
