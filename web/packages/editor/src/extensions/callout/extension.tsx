/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Selection, TextSelection } from "@tiptap/pm/state";
import { ReactNodeViewRenderer } from "@tiptap/react";
// constants
import { CORE_EXTENSIONS } from "@/constants/extension";
// helpers
import { backspaceKeys, selectionBeside } from "@/helpers/delete-keys";
// local imports
import { CustomCalloutBlock } from "./block";
import type { CustomCalloutNodeViewProps } from "./block";
import { CustomCalloutExtensionConfig } from "./extension-config";
import type { CustomCalloutExtensionOptions, CustomCalloutExtensionStorage } from "./types";
import { getStoredBackgroundColor, getStoredLogo } from "./utils";

export const CustomCalloutExtension = CustomCalloutExtensionConfig.extend<
  CustomCalloutExtensionOptions,
  CustomCalloutExtensionStorage
>({
  selectable: true,
  draggable: true,

  addCommands() {
    return {
      insertCallout:
        () =>
        ({ commands }) => {
          // get stored logo values and background color from the local storage
          const storedLogoValues = getStoredLogo();
          const storedBackgroundValue = getStoredBackgroundColor();

          return commands.insertContent({
            type: this.name,
            content: [
              {
                type: CORE_EXTENSIONS.PARAGRAPH,
              },
            ],
            attrs: {
              ...storedLogoValues,
              "data-background": storedBackgroundValue,
            },
          });
        },
    };
  },

  addKeyboardShortcuts() {
    return backspaceKeys(() => {
      const { state, view } = this.editor;
      const { $from, empty } = state.selection;
      const callout = $from.node(-1);
      if (!empty || callout?.type !== this.type || $from.index(-1) > 0 || $from.parentOffset > 0) return false;
      const isEmpty = !$from.parent.content.size;
      // one with nothing in it goes
      if (isEmpty && callout.childCount === 1) return false;
      if (this.editor.commands.undoInputRule()) return true;
      const { tr } = state;
      // an empty paragraph goes itself, the caret staying where it was unless there is no text to stay in
      if (isEmpty) tr.delete($from.before(), $from.after());
      const inside = Selection.near(tr.doc.resolve($from.before()));
      const stays = isEmpty && inside instanceof TextSelection;
      const above = stays ? null : selectionBeside(tr.doc, $from.before(-1), "above");
      view.dispatch(tr.setSelection(above ?? inside).scrollIntoView());
      return true;
    });
  },

  addNodeView() {
    return ReactNodeViewRenderer((props) => (
      <CustomCalloutBlock {...props} node={props.node as CustomCalloutNodeViewProps["node"]} />
    ));
  },
});
