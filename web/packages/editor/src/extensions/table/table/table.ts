/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { CommandProps, ParentConfig } from "@tiptap/core";
import { callOrReturn, getExtensionField, mergeAttributes, Node } from "@tiptap/core";
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
import type { Command } from "@tiptap/pm/state";
import {
  addColumnAfter,
  addColumnBefore,
  addRowAfter,
  addRowBefore,
  CellSelection,
  columnResizing,
  deleteCellSelection,
  goToNextCell,
  toggleHeader,
} from "@tiptap/pm/tables";
// constants
import { CORE_EXTENSIONS } from "@/constants/extension";
// extensions
import { isTabForList } from "@/extensions/custom-list-keymap/list-helpers";
// helpers
import { backspaceKeys, caretOf, deleteKeys, selectionBeside } from "@/helpers/delete-keys";
// local imports
import { DEFAULT_COLUMN_WIDTH } from "../column-widths";
import { ClickBesidePlugin } from "../plugins/click-beside";
import { TableDragStatePlugin } from "../plugins/drag-state";
import { TableCaretPlugin } from "../plugins/drag-handles/caret";
import { TableColumnDragHandlePlugin, TableRowDragHandlePlugin } from "../plugins/drag-handles/plugin";
import { TableInsertPlugin } from "../plugins/insert-handlers/plugin";
import { inWholeTable, TableEditingPlugin } from "../plugins/table-editing";
import { CELL_MIN_WIDTH, TableView } from "./table-view";
import { createTable } from "./utilities/create-table";
import { deleteColumnOrTable } from "./utilities/delete-column";
import { handleDeleteKeyOnTable } from "./utilities/delete-key-shortcut";
import { deleteRowOrTable } from "./utilities/delete-row";

type TableOptions = {
  HTMLAttributes: Record<string, unknown>;
  resizable: boolean;
  handleWidth: number;
  cellMinWidth: number;
  lastColumnResizable: boolean;
  allowTableNodeSelection: boolean;
};

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    [CORE_EXTENSIONS.TABLE]: {
      insertTable: (options?: { rows?: number; cols?: number; withHeaderRow?: boolean }) => ReturnType;
      addColumnBefore: () => ReturnType;
      addColumnAfter: () => ReturnType;
      deleteColumn: () => ReturnType;
      addRowBefore: () => ReturnType;
      addRowAfter: () => ReturnType;
      deleteRow: () => ReturnType;
      toggleHeaderColumn: () => ReturnType;
      toggleHeaderRow: () => ReturnType;
      clearSelectedCells: () => ReturnType;
      goToNextCell: () => ReturnType;
      goToPreviousCell: () => ReturnType;
      setCellSelection: (position: { anchorCell: number; headCell?: number }) => ReturnType;
    };
  }

  interface NodeConfig<Options, Storage> {
    tableRole?:
      | string
      | ((this: {
          name: string;
          options: Options;
          storage: Storage;
          parent: ParentConfig<NodeConfig<Options>>["tableRole"];
        }) => string);
  }
}

const ofWholeTable =
  (command: Command) =>
  () =>
  ({ state, dispatch }: CommandProps) =>
    inWholeTable(command)(state, dispatch);

export const Table = Node.create<TableOptions>({
  name: CORE_EXTENSIONS.TABLE,

  addOptions() {
    return {
      HTMLAttributes: {},
      resizable: true,
      handleWidth: 5,
      cellMinWidth: CELL_MIN_WIDTH,
      lastColumnResizable: true,
      allowTableNodeSelection: true,
    };
  },

  content: "tableRow+",

  tableRole: "table",

  isolating: true,

  group: "block",

  allowGapCursor: false,

  parseHTML() {
    return [{ tag: "table" }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["table", mergeAttributes(this.options.HTMLAttributes, HTMLAttributes), ["tbody", 0]];
  },

  addCommands() {
    return {
      insertTable:
        ({ rows = 3, cols = 3, withHeaderRow = false } = {}) =>
        ({ tr, dispatch, editor }) => {
          const node = createTable({
            schema: editor.schema,
            rowsCount: rows,
            colsCount: cols,
            withHeaderRow,
            columnWidth: DEFAULT_COLUMN_WIDTH,
          });
          if (dispatch) {
            const offset = tr.selection.anchor + 1;

            tr.replaceSelectionWith(node)
              .scrollIntoView()
              .setSelection(TextSelection.near(tr.doc.resolve(offset)));
          }

          return true;
        },
      addColumnBefore: ofWholeTable(addColumnBefore),
      addColumnAfter: ofWholeTable(addColumnAfter),
      deleteColumn: ofWholeTable(deleteColumnOrTable),
      addRowBefore: ofWholeTable(addRowBefore),
      addRowAfter: ofWholeTable(addRowAfter),
      deleteRow: ofWholeTable(deleteRowOrTable),
      toggleHeaderColumn: ofWholeTable(toggleHeader("column")),
      toggleHeaderRow: ofWholeTable(toggleHeader("row")),
      clearSelectedCells:
        () =>
        ({ state, dispatch }) =>
          deleteCellSelection(state, dispatch),
      goToNextCell:
        () =>
        ({ state, dispatch }) =>
          goToNextCell(1)(state, dispatch),
      goToPreviousCell:
        () =>
        ({ state, dispatch }) =>
          goToNextCell(-1)(state, dispatch),
      setCellSelection:
        (position) =>
        ({ tr, dispatch }) => {
          if (dispatch) {
            const selection = CellSelection.create(tr.doc, position.anchorCell, position.headCell);
            tr.setSelection(selection);
          }
          return true;
        },
    };
  },

  addKeyboardShortcuts() {
    // prosemirror-tables has the second for the plain keys, and those with Command, alone
    const onDelete = () =>
      handleDeleteKeyOnTable(this.editor) || deleteCellSelection(this.editor.state, this.editor.view.dispatch);
    // At the end of a text. ProseMirror would select all of the block below, a callout with more in it, where that begins
    // with a table; an empty paragraph it takes away.
    const selectTableBelow = () => {
      const { state, view } = this.editor;
      const $caret = caretOf(this.editor);
      if (!$caret?.parentOffset || $caret.parentOffset < $caret.parent.content.size) return false;
      const below = selectionBeside(state.doc, $caret.after(), "below");
      if (!(below instanceof NodeSelection) || below.node.type !== this.type) return false;
      view.dispatch(state.tr.setSelection(below).scrollIntoView());
      return true;
    };
    return {
      Tab: () => {
        if (!this.editor.isActive(CORE_EXTENSIONS.TABLE)) return false;

        if (isTabForList(this.editor.state.selection.$from)) {
          return false;
        }

        if (this.editor.commands.goToNextCell()) {
          return true;
        }

        // the last row may lack the cell to go to
        if (this.editor.commands.command(ofWholeTable(goToNextCell(1))())) {
          return true;
        }

        if (!this.editor.can().addRowAfter()) {
          return false;
        }

        return this.editor.chain().addRowAfter().goToNextCell().run();
      },
      "Shift-Tab": () => {
        if (!this.editor.isActive(CORE_EXTENSIONS.TABLE)) return false;

        if (this.editor.isActive(CORE_EXTENSIONS.LIST_ITEM) || this.editor.isActive(CORE_EXTENSIONS.TASK_ITEM)) {
          return false;
        }

        return this.editor.commands.goToPreviousCell();
      },
      ...backspaceKeys(onDelete),
      ...deleteKeys(() => onDelete() || selectTableBelow()),
    };
  },

  addNodeView() {
    return ({ node }) => {
      const { cellMinWidth } = this.options;

      return new TableView(node, cellMinWidth);
    };
  },

  addProseMirrorPlugins() {
    const isResizable = this.options.resizable && this.editor.isEditable;

    const plugins = [
      TableEditingPlugin(this.editor, {
        allowTableNodeSelection: this.options.allowTableNodeSelection,
      }),
      ClickBesidePlugin(),
      TableDragStatePlugin,
      TableInsertPlugin(this.editor),
      TableColumnDragHandlePlugin(this.editor),
      TableCaretPlugin(),
      TableRowDragHandlePlugin(this.editor),
    ];

    if (isResizable) {
      plugins.unshift(
        columnResizing({
          handleWidth: this.options.handleWidth,
          cellMinWidth: this.options.cellMinWidth,
          // The plugin's own view of a table would take over once React takes ours away with the editor. It reads what is
          // put into it, so the insert buttons would count as input: as Enter on Android, again for each table redrawn.
          View: null,
          lastColumnResizable: this.options.lastColumnResizable,
        })
      );
    }

    return plugins;
  },

  extendNodeSchema(extension) {
    const context = {
      name: extension.name,
      options: extension.options,
      storage: extension.storage,
    };

    return {
      tableRole: callOrReturn(getExtensionField(extension, "tableRole", context)),
    };
  },
});
