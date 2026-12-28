/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Extension, isiOS, isMacOS } from "@tiptap/core";
// constants
import { CORE_EXTENSIONS } from "@/constants/extension";
// extensions
import { handleBackspace, handleDelete } from "@/extensions/custom-list-keymap/list-helpers";

export const ListKeymap = ({ tabIndex }: { tabIndex?: number }) =>
  Extension.create({
    name: "listKeymap",

    addKeyboardShortcuts() {
      const onBackspace = () => handleBackspace(this.editor);
      const onDelete = () => handleDelete(this.editor);
      // every key that tiptap's own keymap has for the two, whose fallback deletes what it could not join
      return {
        Tab: () => {
          if (this.editor.isActive(CORE_EXTENSIONS.LIST_ITEM) || this.editor.isActive(CORE_EXTENSIONS.TASK_ITEM)) {
            if (this.editor.commands.sinkListItem(CORE_EXTENSIONS.LIST_ITEM)) {
              return true;
            } else if (this.editor.commands.sinkListItem(CORE_EXTENSIONS.TASK_ITEM)) {
              return true;
            }
            return true;
          }
          // if tabIndex is set, we don't want to handle Tab key
          if (tabIndex !== undefined && tabIndex !== null) {
            return false;
          }
          return true;
        },
        "Shift-Tab": () => {
          if (this.editor.commands.liftListItem(CORE_EXTENSIONS.LIST_ITEM)) {
            return true;
          } else if (this.editor.commands.liftListItem(CORE_EXTENSIONS.TASK_ITEM)) {
            return true;
          }
          // if tabIndex is set, we don't want to handle Tab key
          if (tabIndex !== undefined && tabIndex !== null) {
            return false;
          }
          return true;
        },
        Backspace: onBackspace,
        "Mod-Backspace": onBackspace,
        "Shift-Backspace": onBackspace,
        Delete: onDelete,
        "Mod-Delete": onDelete,
        ...((isMacOS() || isiOS()) && {
          "Ctrl-h": onBackspace,
          "Alt-Backspace": onBackspace,
          "Ctrl-d": onDelete,
          "Ctrl-Alt-Backspace": onDelete,
          "Alt-Delete": onDelete,
          "Alt-d": onDelete,
        }),
      };
    },
  });
