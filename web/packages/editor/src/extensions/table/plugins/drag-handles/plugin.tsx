/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Editor } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { TableMap } from "@tiptap/pm/tables";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { ReactRenderer } from "@tiptap/react";
import type { ReactElement, ReactPortal } from "react";
import { createPortal } from "react-dom";
// extensions
import { findTable, getTableCellWidgetDecorationPos } from "@/extensions/table/table/utilities/helpers";
// local imports
import { ColumnDragHandle } from "./column/drag-handle";
import { RowDragHandle } from "./row/drag-handle";

const Handles = ({ portals }: { portals: ReactPortal[] }) => portals;

/**
 * Puts a handle into the first cell of each row, or of each column, of the table that the caret is in.
 *
 * One renderer draws all of them: each time that one is added, TipTap goes through everything that all of them draw.
 */
const handlesPlugin = (
  editor: Editor,
  name: string,
  /** where the first cells are in the map of the table */
  firstCells: (map: TableMap) => number[],
  handleOf: (index: number) => ReactElement
) => {
  const key = new PluginKey<DecorationSet>(name);
  /** what is drawn in the elements that ProseMirror has in the page */
  const portals = new Map<Node, ReactPortal>();
  let isDrawn = true;
  let renderer: ReactRenderer | undefined;

  const draw = () => {
    if (isDrawn) return;
    isDrawn = true;
    const props = { portals: [...portals.values()] };
    if (renderer) renderer.updateProps(props);
    else renderer = new ReactRenderer(Handles, { editor, props });
  };

  const handleAt = (pos: number, index: number) =>
    Decoration.widget(
      pos,
      () => {
        const element = document.createElement("div");
        portals.set(element, createPortal(handleOf(index), element, String(index)));
        isDrawn = false;
        return element;
      },
      {
        index,
        ignoreSelection: true,
        stopEvent: () => true,
        destroy: (element) => {
          portals.delete(element);
          isDrawn = false;
        },
      }
    );

  return new Plugin<DecorationSet>({
    key,
    state: {
      init: () => DecorationSet.empty,
      apply(tr, handles, oldState, newState) {
        const table = findTable(newState.selection);
        if (!editor.isEditable || !table) return DecorationSet.empty;
        // Without handles yet, this is the table that the document starts with: the caret is in it before any change.
        if (handles !== DecorationSet.empty && !tr.docChanged && newState.selection.eq(oldState.selection))
          return handles;
        const map = TableMap.get(table.node);
        // A merged cell is the first one of several. It has one handle, that of the last. A row may also have none.
        const cells = new Map<number, number>();
        firstCells(map).forEach((cell, index) => {
          if (map.map[cell]) cells.set(getTableCellWidgetDecorationPos(table, map, cell), index);
        });
        const mapped = handles.map(tr.mapping, tr.doc);
        // Each that still is in the place of its row or column stays in the page: a click on it may be under way.
        const others = mapped.find().filter(({ from, spec }) => {
          if (cells.get(from) !== spec.index) return true;
          cells.delete(from);
          return false;
        });
        return mapped.remove(others).add(
          newState.doc,
          Array.from(cells, ([pos, index]) => handleAt(pos, index))
        );
      },
    },
    props: {
      decorations: (state) => (editor.isEditable ? key.getState(state) : undefined),
    },
    view() {
      draw();
      return {
        update: draw,
        // ProseMirror also does this to all plugins when one is added, and then begins anew.
        destroy() {
          renderer?.destroy();
          renderer = undefined;
          isDrawn = false;
        },
      };
    },
  });
};

export const TableRowDragHandlePlugin = (editor: Editor) =>
  handlesPlugin(
    editor,
    "tableRowDragHandlePlugin",
    ({ height, width }) => Array.from({ length: height }, (_, row) => row * width),
    (row) => <RowDragHandle editor={editor} row={row} />
  );

export const TableColumnDragHandlePlugin = (editor: Editor) =>
  handlesPlugin(
    editor,
    "tableColumnDragHandlePlugin",
    ({ width }) => Array.from({ length: width }, (_, col) => col),
    (col) => <ColumnDragHandle col={col} editor={editor} />
  );
