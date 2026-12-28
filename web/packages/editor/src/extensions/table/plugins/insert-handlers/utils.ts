/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { Editor } from "@tiptap/core";
import type { Transaction } from "@tiptap/pm/state";
import { addColumn, removeColumn, addRow, removeRow, TableMap } from "@tiptap/pm/tables";
import type { TableRect } from "@tiptap/pm/tables";
// extensions
import { CONTROL_TAB_INDEX } from "@/extensions/block-controls";
// local imports
import type { Axis } from "../../table/utilities/helpers";
import { isCellEmpty } from "../../table/utilities/helpers";
import { inWholeTable } from "../table-editing";

const addSvg = `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
<path
  d="M8.5 7.49988V3.49988C8.5 3.22374 8.27614 2.99988 8 2.99988C7.72386 2.99988 7.5 3.22374 7.5 3.49988L7.5 7.49988L3.5 7.49988C3.22386 7.49988 3 7.72374 3 7.99988C3 8.27602 3.22386 8.49988 3.5 8.49988H7.5L7.5 12.4999C7.5 12.776 7.72386 12.9999 8 12.9999C8.27614 12.9999 8.5 12.776 8.5 12.4999L8.5 8.49988L12.5 8.49988C12.7761 8.49988 13 8.27602 13 7.99988C13 7.72374 12.7761 7.49988 12.5 7.49988L8.5 7.49988Z"
  fill="currentColor"
/>
</svg>`;

export type TableInfo = {
  tableElement: HTMLElement;
  tablePos: number;
  columnButtonElement?: HTMLElement;
  rowButtonElement?: HTMLElement;
  dragMarkerContainerElement?: HTMLElement;
};

/** What an insert button is of each kind, and how far it is dragged, in pixels, for each column or row. */
const INSERT_BUTTONS: Record<Axis, { className: string; step: number }> = {
  column: { className: "table-column-insert-button", step: 150 },
  row: { className: "table-row-insert-button", step: 40 },
};

/** How far the mouse goes, in pixels, before it drags the button. */
const DRAG_THRESHOLD = 5;

/**
 * The button after the last column, or the last row, of a table: a click adds one, and so does each step that it is
 * dragged ahead; each step back takes the last one out while that is empty.
 */
export const createInsertButton = (editor: Editor, tableInfo: TableInfo, axis: Axis): HTMLElement => {
  const { className, step } = INSERT_BUTTONS[axis];
  const mouseAt = ({ clientX, clientY }: MouseEvent) => (axis === "column" ? clientX : clientY);

  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.tabIndex = CONTROL_TAB_INDEX;

  const icon = document.createElement("span");
  icon.innerHTML = addSvg;
  button.appendChild(icon);

  let start = 0;
  let lastAction = 0;
  let isDragging = false;

  const onMouseDown = (e: MouseEvent) => {
    if (e.button !== 0) return; // Only left mouse button

    e.preventDefault();
    e.stopPropagation();

    start = mouseAt(e);
    lastAction = start;
    isDragging = false;

    document.addEventListener("mousemove", onMouseMove);
    document.addEventListener("mouseup", onMouseUp);
  };

  const onMouseMove = (e: MouseEvent) => {
    const at = mouseAt(e);
    if (!isDragging && Math.abs(at - start) > DRAG_THRESHOLD) {
      isDragging = true;

      // Visual feedback
      button.classList.add("dragging");
      document.body.style.userSelect = "none";
    }
    if (!isDragging || Math.abs(at - lastAction) < step) return;

    const changed = at > lastAction ? insertAfterLast(editor, tableInfo, axis) : removeLast(editor, tableInfo, axis);
    if (changed || at > lastAction) lastAction = at;
  };

  const onMouseUp = () => {
    document.removeEventListener("mousemove", onMouseMove);
    document.removeEventListener("mouseup", onMouseUp);

    if (isDragging) {
      // Clean up drag state
      button.classList.remove("dragging");
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    } else {
      // Handle as click if no dragging occurred
      insertAfterLast(editor, tableInfo, axis);
    }
    isDragging = false;
  };

  button.addEventListener("mousedown", onMouseDown);
  // A click of the mouse is told by its up. One of a key has none.
  button.addEventListener("click", (e) => {
    if (e.detail === 0) insertAfterLast(editor, tableInfo, axis);
  });

  // Prevent context menu and text selection
  button.addEventListener("contextmenu", (e) => e.preventDefault());
  button.addEventListener("selectstart", (e) => e.preventDefault());

  return button;
};

export const findAllTables = (editor: Editor): TableInfo[] => {
  const tables: TableInfo[] = [];
  editor.state.doc.descendants((node, pos) => {
    if (node.type.spec.tableRole === "table") {
      const dom = editor.view.nodeDOM(pos);
      const tableElement = dom instanceof HTMLElement ? dom.querySelector<HTMLElement>(":scope > table") : null;
      if (tableElement) tables.push({ tableElement, tablePos: pos });
    }
    return !node.isTextblock;
  });
  return tables;
};

/** Changes the table that a button is in. That may not be the one with the caret. */
const changeTable = (
  editor: Editor,
  { tableElement }: TableInfo,
  change: (tr: Transaction, rect: TableRect) => Transaction | undefined
): boolean => {
  const tablePos = findAllTables(editor).find((table) => table.tableElement === tableElement)?.tablePos;
  if (tablePos === undefined) return false;
  return inWholeTable((state, dispatch) => {
    const table = state.doc.nodeAt(tablePos)!;
    const map = TableMap.get(table);
    const rect = { map, table, tableStart: tablePos + 1, top: 0, left: 0, bottom: map.height, right: map.width };
    const tr = change(state.tr, rect);
    if (tr) dispatch?.(tr);
    return !!tr;
  }, tablePos)(editor.state, editor.view.dispatch);
};

const insertAfterLast = (editor: Editor, tableInfo: TableInfo, axis: Axis): boolean =>
  changeTable(editor, tableInfo, (tr, rect) =>
    axis === "column" ? addColumn(tr, rect, rect.right) : addRow(tr, rect, rect.bottom)
  );

/** Takes the last column or row out, unless there is something in it, or no other. */
const removeLast = (editor: Editor, tableInfo: TableInfo, axis: Axis): boolean =>
  changeTable(editor, tableInfo, (tr, rect) => {
    const { map, table } = rect;
    const last = (axis === "column" ? map.width : map.height) - 1;
    const cells =
      axis === "column"
        ? Array.from({ length: map.height }, (_, row) => map.map[row * map.width + last])
        : map.map.slice(last * map.width);
    if (last < 1 || !cells.every((cell) => isCellEmpty(table.nodeAt(cell)))) return undefined;
    if (axis === "column") removeColumn(tr, rect, last);
    else removeRow(tr, rect, last);
    return tr;
  });
