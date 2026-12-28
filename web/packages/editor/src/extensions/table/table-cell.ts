/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { mergeAttributes, Node } from "@tiptap/core";
import { TableMap } from "@tiptap/pm/tables";
// constants
import { CORE_EXTENSIONS } from "@/constants/extension";
// extensions
import { colorAttribute } from "@/extensions/color-attribute";
// helpers
import { findParentNodeOfType } from "@/helpers/common";
import { backspaceKeys } from "@/helpers/delete-keys";
// local imports
import { cellBackgroundStyle } from "./cell-background";
import { columnWidthsAttribute } from "./column-widths";
import { TableCellSelectionOutlinePlugin } from "./plugins/selection-outline/plugin";
import { isCellEmpty } from "./table/utilities/helpers";

type TableCellOptions = {
  HTMLAttributes: Record<string, unknown>;
};

export const TableCell = Node.create<TableCellOptions>({
  name: CORE_EXTENSIONS.TABLE_CELL,

  addOptions() {
    return {
      HTMLAttributes: {},
    };
  },

  content: "block+",

  addAttributes() {
    return {
      colspan: {
        default: 1,
      },
      rowspan: {
        default: 1,
      },
      colwidth: columnWidthsAttribute,
      background: colorAttribute("background"),
      textColor: colorAttribute("textcolor"),
    };
  },

  tableRole: "cell",

  isolating: true,

  addProseMirrorPlugins() {
    return [TableCellSelectionOutlinePlugin(this.editor)];
  },

  addKeyboardShortcuts() {
    // A table of one empty cell: the cell is selected, for the next press to take the table away.
    return backspaceKeys(() => {
      const { selection } = this.editor.state;
      const { $from, empty } = selection;
      const table = findParentNodeOfType(selection, [CORE_EXTENSIONS.TABLE]);
      const cell = findParentNodeOfType(selection, [CORE_EXTENSIONS.TABLE_CELL, CORE_EXTENSIONS.TABLE_HEADER]);
      if (!empty || !table || !cell || $from.index(cell.depth) > 0 || !isCellEmpty(cell.node)) return false;
      const { width, height } = TableMap.get(table.node);
      return (
        width === 1 &&
        height === 1 &&
        this.editor.commands.setCellSelection({ anchorCell: cell.pos, headCell: cell.pos })
      );
    });
  },

  parseHTML() {
    return [{ tag: "td" }];
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      "td",
      mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, {
        style: `${cellBackgroundStyle(node.attrs.background)} color: ${node.attrs.textColor};`,
      }),
      0,
    ];
  },
});
