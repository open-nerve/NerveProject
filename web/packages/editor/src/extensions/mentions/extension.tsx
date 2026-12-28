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
  const { openSearch, renderError, scope, renderComponent, getMentionedEntityDetails } = options;
  return CustomMentionExtensionConfig.extend({
    addOptions(this) {
      return {
        ...this.parent?.(),
        renderComponent,
        getMentionedEntityDetails,
      };
    },

    addNodeView() {
      const draw = ReactNodeViewRenderer((props) => (
        <MentionNodeView {...props} node={props.node as MentionNodeViewProps["node"]} />
      ));
      return (props) => {
        const view = draw(props);
        // A press puts the browser's caret in the name, where nothing can be typed. TipTap has ProseMirror ignore that; it
        // is to put the caret beside the mention instead. Letters of the name that are selected, to be copied, stay so.
        view.ignoreMutation = ({ type }) => type !== "selection" || !document.getSelection()?.isCollapsed;
        return view;
      };
    },
  }).configure({
    suggestion: {
      render: openSearch
        ? suggestionDropdown({
            extension: CORE_EXTENSIONS.MENTION,
            List: MentionsListDropdown,
            getProps: () => ({ openSearch, renderError, scope }),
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
