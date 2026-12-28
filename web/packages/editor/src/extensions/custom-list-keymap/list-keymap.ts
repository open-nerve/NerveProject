/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Extension } from "@tiptap/core";
// constants
import { CORE_EXTENSIONS } from "@/constants/extension";
// extensions
import { handleBackspace, handleDelete, isTabForList } from "@/extensions/custom-list-keymap/list-helpers";
// helpers
import { backspaceKeys, deleteKeys } from "@/helpers/delete-keys";

/**
 * Tab and Shift+Tab put an item of a list deeper and back. In a table they go from cell to cell (Table), and in code Tab is
 * a character. Anywhere else they are the browser's, to go on to the next control: the arrow keys lead out of all three.
 */
export const ListKeymap = Extension.create({
  name: "listKeymap",

  addKeyboardShortcuts() {
    const inItems = (command: "sinkListItem" | "liftListItem") =>
      [CORE_EXTENSIONS.LIST_ITEM, CORE_EXTENSIONS.TASK_ITEM].some((item) => this.editor.commands[command](item));
    // whoever puts selected lines in, or back, does not mean to leave them
    const isInCode = () => !!this.editor.state.selection.$from.parent.type.spec.code;
    return {
      Tab: () => {
        if (!isTabForList(this.editor.state.selection.$from)) return isInCode();
        inItems("sinkListItem");
        return true;
      },
      "Shift-Tab": () => inItems("liftListItem") || isInCode(),
      ...backspaceKeys(() => handleBackspace(this.editor)),
      ...deleteKeys(() => handleDelete(this.editor)),
    };
  },
});
