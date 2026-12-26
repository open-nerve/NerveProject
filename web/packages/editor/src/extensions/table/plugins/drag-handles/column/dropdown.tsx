/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { Editor } from "@tiptap/core";
import { TableMap } from "@tiptap/pm/tables";
import {
  ArrowNarrowLeftOutline,
  ArrowNarrowRightOutline,
  CloseOutline,
  CopyOutline,
  DeleteOutline,
  ToggleFilled,
} from "@makeplane/propel/icons";
import type { LucideIcon } from "lucide-react";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import type { ISvgIcons } from "@nerve/propel/icons";
// extensions
import { findTable, getSelectedColumns } from "@/extensions/table/table/utilities/helpers";
// local imports
import { duplicateColumns } from "../actions";
import { inWholeTable } from "../../table-editing";
import { TableDragHandleDropdownColorSelector } from "../color-selector";

const DROPDOWN_ITEMS: {
  key: string;
  i18n_label: string;
  icon: LucideIcon | React.FC<ISvgIcons>;
  action: (editor: Editor) => void;
}[] = [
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
  {
    key: "duplicate",
    i18n_label: "editor.duplicate",
    icon: CopyOutline,
    action: (editor) =>
      inWholeTable(({ selection, tr }, dispatch) => {
        const table = findTable(selection);
        if (!table) return false;
        dispatch?.(duplicateColumns(table, getSelectedColumns(selection, TableMap.get(table.node)), tr));
        return true;
      })(editor.state, editor.view.dispatch),
  },
  {
    key: "clear-contents",
    i18n_label: "editor.table.clear_contents",
    icon: CloseOutline,
    action: (editor) => editor.chain().focus().clearSelectedCells().run(),
  },
  {
    key: "delete",
    i18n_label: "common.actions.delete",
    icon: DeleteOutline,
    action: (editor) => editor.chain().focus().deleteColumn().run(),
  },
];

type Props = {
  editor: Editor;
  onClose: () => void;
};

export function ColumnOptionsDropdown(props: Props) {
  const { editor, onClose } = props;
  const { t } = useTranslation();

  return (
    <>
      <button
        type="button"
        className="flex w-full items-center justify-between gap-2 truncate rounded-sm px-1 py-1.5 text-left text-11 text-secondary hover:bg-layer-1"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          editor.chain().focus().toggleHeaderColumn().run();
          onClose();
        }}
      >
        <div className="flex-grow truncate">{t("editor.table.header_column")}</div>
        <ToggleFilled className="size-3 shrink-0" />
      </button>
      <hr className="my-2 border-subtle" />
      <TableDragHandleDropdownColorSelector editor={editor} onSelect={onClose} />
      {DROPDOWN_ITEMS.map((item) => (
        <button
          key={item.key}
          type="button"
          className="flex w-full items-center gap-2 truncate rounded-sm px-1 py-1.5 text-left text-11 text-secondary hover:bg-layer-1"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            item.action(editor);
            onClose();
          }}
        >
          <item.icon className="size-3 shrink-0" />
          <div className="flex-grow truncate">{t(item.i18n_label)}</div>
        </button>
      ))}
    </>
  );
}
