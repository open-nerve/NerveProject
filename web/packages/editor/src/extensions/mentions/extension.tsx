/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { ReactNodeViewRenderer } from "@tiptap/react";
import { findSuggestionMatch } from "@tiptap/suggestion";
// constants
import { CORE_EXTENSIONS } from "@/constants/extension";
// helpers
import { suggestionDropdown } from "@/helpers/suggestion-dropdown";
// types
import type { TMentionHandler } from "@/types";
// extension config
import { CustomMentionExtensionConfig } from "./extension-config";
// node view
import type { MentionNodeViewProps } from "./mention-node-view";
import { MentionNodeView } from "./mention-node-view";
// dropdown
import { MentionsListDropdown } from "./mentions-list-dropdown";

export function CustomMentionExtension(options: TMentionHandler) {
  const { searchCallback, renderError, scope, renderComponent, getMentionedEntityDetails } = options;
  return CustomMentionExtensionConfig.extend({
    addOptions(this) {
      return {
        ...this.parent?.(),
        renderComponent,
        getMentionedEntityDetails,
      };
    },

    addNodeView() {
      return ReactNodeViewRenderer((props) => (
        <MentionNodeView {...props} node={props.node as MentionNodeViewProps["node"]} />
      ));
    },
  }).configure({
    suggestion: {
      render: searchCallback
        ? suggestionDropdown({
            extension: CORE_EXTENSIONS.MENTION,
            List: MentionsListDropdown,
            getProps: () => ({ searchCallback, renderError, scope }),
          })
        : () => ({}),
      // A name can have spaces in it, but does not start with one: "meet @ 5pm" mentions nobody.
      allowSpaces: true,
      findSuggestionMatch: (config) => {
        const match = findSuggestionMatch(config);
        return match && /^\s/.test(match.query) ? null : match;
      },
    },
  });
}
