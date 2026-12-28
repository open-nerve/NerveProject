/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { Editor } from "@tiptap/core";
import type { Selection, Transaction } from "@tiptap/pm/state";
import { TableMap } from "@tiptap/pm/tables";
import {
  ArrowDownOutline,
  ArrowNarrowLeftOutline,
  ArrowNarrowRightOutline,
  CloseOutline,
  CopyOutline,
  DeleteOutline,
  ToggleFilled,
  TopArrowOutline,
} from "@makeplane/propel/icons";
import type { LucideIcon } from "lucide-react";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import type { ISvgIcons } from "@nerve/propel/icons";
// constants
import { CORE_EXTENSIONS } from "@/constants/extension";
// extensions
import { findTable, getSelectedColumns, getSelectedRows } from "@/extensions/table/table/utilities/helpers";
import type { Axis, TableNodeLocation } from "@/extensions/table/table/utilities/helpers";
// local imports
import { inWholeTable } from "../table-editing";
import { duplicateColumns, duplicateRows } from "./actions";
import { TableDragHandleDropdownColorSelector } from "./color-selector";

/** Does something to the selected rows or columns, and gives the focus to the text. */
export type TableAction = (editor: Editor) => void;

type Item = {
  key: string;
  i18n_label: string;
  icon: LucideIcon | React.FC<ISvgIcons>;
  action: TableAction;
};

const duplicate = (change: (table: TableNodeLocation, selection: Selection, tr: Transaction) => Transaction): Item => ({
  key: "duplicate",
  i18n_label: "editor.duplicate",
  icon: CopyOutline,
  action: (editor) => {
    inWholeTable(({ selection, tr }, dispatch) => {
      const table = findTable(selection);
      if (!table) return false;
      dispatch?.(change(table, selection, tr));
      return true;
    })(editor.state, editor.view.dispatch);
    editor.commands.focus();
  },
});

const CLEAR_CONTENTS: Item = {
  key: "clear-contents",
  i18n_label: "editor.table.clear_contents",
  icon: CloseOutline,
  action: (editor) => editor.chain().focus().clearSelectedCells().run(),
};

const remove = (action: Item["action"]): Item => ({
  key: "delete",
  i18n_label: "common.actions.delete",
  icon: DeleteOutline,
  action,
});

const OPTIONS: Record<Axis, { header: Pick<Item, "i18n_label" | "action">; items: Item[] }> = {
  column: {
    header: {
      i18n_label: "editor.table.header_column",
      action: (editor) => editor.chain().focus().toggleHeaderColumn().run(),
    },
    items: [
      {
        key: "insert-left",
        i18n_label: "editor.table.insert_left",
        icon: ArrowNarrowLeftOutline,
        action: (editor) => editor.chain().focus().addColumnBefore().run(),
      },
      {
        key: "insert-right",
        i18n_label: "editor.table.insert_right",
        icon: ArrowNarrowRightOutline,
        action: (editor) => editor.chain().focus().addColumnAfter().run(),
      },
      duplicate((table, selection, tr) =>
        duplicateColumns(table, getSelectedColumns(selection, TableMap.get(table.node)), tr)
      ),
      CLEAR_CONTENTS,
      remove((editor) => editor.chain().focus().deleteColumn().run()),
    ],
  },
  row: {
    header: {
      i18n_label: "editor.table.header_row",
      action: (editor) => editor.chain().focus().toggleHeaderRow().run(),
    },
    items: [
      {
        key: "insert-above",
        i18n_label: "editor.table.insert_above",
        icon: TopArrowOutline,
        action: (editor) => editor.chain().focus().addRowBefore().run(),
      },
      {
        key: "insert-below",
        i18n_label: "editor.table.insert_below",
        icon: ArrowDownOutline,
        action: (editor) => editor.chain().focus().addRowAfter().run(),
      },
      duplicate((table, selection, tr) =>
        duplicateRows(table, getSelectedRows(selection, TableMap.get(table.node)), tr)
      ),
      CLEAR_CONTENTS,
      remove((editor) => editor.chain().focus().deleteRow().run()),
    ],
  },
};

const setBackground =
  (background: string | null): TableAction =>
  (editor) =>
    editor
      .chain()
      .focus()
      .updateAttributes(CORE_EXTENSIONS.TABLE_CELL, { background })
      .updateAttributes(CORE_EXTENSIONS.TABLE_HEADER, { background })
      .run();

type Props = {
  axis: Axis;
  onChoose: (action: TableAction) => void;
};

/** What the menu of a row or a column does to those selected. */
export function TableAxisOptions(props: Props) {
  const { axis, onChoose } = props;
  const { header, items } = OPTIONS[axis];
  const { t } = useTranslation();

  return (
    <>
      <button
        type="button"
        className="flex w-full items-center justify-between gap-2 truncate rounded-sm px-1 py-1.5 text-left text-11 text-secondary hover:bg-layer-1"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onChoose(header.action);
        }}
      >
        <div className="flex-grow truncate">{t(header.i18n_label)}</div>
        <ToggleFilled className="size-3 shrink-0" />
      </button>
      <hr className="my-2 border-subtle" />
      <TableDragHandleDropdownColorSelector onSelect={(background) => onChoose(setBackground(background))} />
      {items.map((item) => (
        <button
          key={item.key}
          type="button"
          className="flex w-full items-center gap-2 truncate rounded-sm px-1 py-1.5 text-left text-11 text-secondary hover:bg-layer-1"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onChoose(item.action);
          }}
        >
          <item.icon className="size-3 shrink-0" />
          <div className="flex-grow truncate">{t(item.i18n_label)}</div>
        </button>
      ))}
    </>
  );
}
