/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { mergeAttributes } from "@tiptap/core";
import type { MentionOptions } from "@tiptap/extension-mention";
import { Mention } from "@tiptap/extension-mention";
import type { Node as NodeType } from "@tiptap/pm/model";
// extensions
import { stringAttribute } from "@/extensions/string-attribute";
// types
import type { TMentionHandler } from "@/types";
// local types
import type { TMentionComponentAttributes } from "./types";
import { EMentionComponentAttributeNames } from "./types";

export type TMentionExtensionOptions = MentionOptions & {
  renderComponent: TMentionHandler["renderComponent"];
  getMentionedEntityDetails: TMentionHandler["getMentionedEntityDetails"];
};

export const CustomMentionExtensionConfig = Mention.extend<TMentionExtensionOptions>({
  addAttributes() {
    return {
      [EMentionComponentAttributeNames.ID]: stringAttribute(EMentionComponentAttributeNames.ID),
      [EMentionComponentAttributeNames.ENTITY_IDENTIFIER]: stringAttribute(
        EMentionComponentAttributeNames.ENTITY_IDENTIFIER
      ),
      [EMentionComponentAttributeNames.ENTITY_NAME]: stringAttribute(EMentionComponentAttributeNames.ENTITY_NAME),
    };
  },

  parseHTML() {
    return [
      {
        tag: "mention-component",
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return ["mention-component", mergeAttributes(HTMLAttributes)];
  },

  renderText({ node }) {
    return getMentionDisplayText(this.options, node);
  },

  // The Backspace of the library also takes out what comes right after the mention.
  addKeyboardShortcuts() {
    return {
      Backspace: ({ editor }) => {
        const { empty, from, $from } = editor.state.selection;
        if (!empty || $from.nodeBefore?.type !== this.type) return false;
        return editor.commands.deleteRange({ from: from - 1, to: from });
      },
    };
  },
});

function getMentionDisplayText(options: TMentionExtensionOptions, node: NodeType): string {
  const attrs = node.attrs as TMentionComponentAttributes;
  const mentionEntityId = attrs[EMentionComponentAttributeNames.ENTITY_IDENTIFIER];
  const mentionEntityDetails = options.getMentionedEntityDetails?.(mentionEntityId ?? "");
  return `@${mentionEntityDetails?.display_name ?? attrs[EMentionComponentAttributeNames.ID] ?? mentionEntityId}`;
}
