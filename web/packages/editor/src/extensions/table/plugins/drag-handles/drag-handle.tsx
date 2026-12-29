/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import {
  shift,
  flip,
  useDismiss,
  useFloating,
  useInteractions,
  autoUpdate,
  useClick,
  useRole,
  FloatingOverlay,
  FloatingPortal,
  FloatingFocusManager,
} from "@floating-ui/react";
import type { Editor } from "@tiptap/core";
import { MoreHorizontalOutline } from "@makeplane/propel/icons";
import { useCallback, useEffect, useRef, useState } from "react";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import { cn, isComposing } from "@nerve/utils";
// constants
import { CORE_EXTENSIONS } from "@/constants/extension";
// extensions
import { CONTROL_TAB_INDEX } from "@/extensions/block-controls";
import { findTable, isCellSelection, selectColumn, selectRow } from "@/extensions/table/table/utilities/helpers";
import type { Axis } from "@/extensions/table/table/utilities/helpers";
// local imports
import { inWholeTable } from "../table-editing";
import { getMove, moveSelected } from "./actions";
import { endWithCaret } from "./caret";
import { TableAxisOptions } from "./dropdown";
import type { TableAction } from "./dropdown";
import { getDragMarker, getDropMarker, hideMarker, showDragMarker, showDropMarker } from "./marker-utils";
import { constructDragPreview, getDropLine, getEdges, getTableSize, selectByHandle, showCellContent } from "./utils";

/** What a handle of each kind is and where it is: over the middle of a column's upper side, of a row's left one. */
const HANDLES = {
  column: {
    label: "editor.table.column_options",
    select: selectColumn,
    containerClassName: "table-col-handle-container w-full -translate-y-1/2",
    buttonClassName: "px-1",
    iconClassName: "",
  },
  row: {
    label: "editor.table.row_options",
    select: selectRow,
    containerClassName: "table-row-handle-container h-full -translate-x-1/2",
    buttonClassName: "py-1",
    iconClassName: "rotate-90",
  },
} as const;

export type TableDragHandleProps = {
  axis: Axis;
  editor: Editor;
  /** Which of the table's rows, or columns, it is the handle of. */
  index: number;
};

/** The handle of a row or a column, which selects it: a click opens its menu, a drag moves it. */
export function TableDragHandle(props: TableDragHandleProps) {
  const { axis, editor, index } = props;
  const { label, select, containerClassName, buttonClassName, iconClassName } = HANDLES[axis];
  const { t } = useTranslation();
  // states
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  // Track active event listeners for cleanup
  const activeListenersRef = useRef<{
    mouseup?: (e: MouseEvent) => void;
    mousemove?: (e: MouseEvent) => void;
  }>({});

  // whether the user was in the text when the menu opened
  const hadCaretRef = useRef(false);

  // Cleanup window event listeners on unmount
  useEffect(() => {
    const listenersRef = activeListenersRef.current;
    return () => {
      // Remove any lingering window event listeners when component unmounts
      if (listenersRef.mouseup) {
        window.removeEventListener("mouseup", listenersRef.mouseup);
      }
      if (listenersRef.mousemove) {
        window.removeEventListener("mousemove", listenersRef.mousemove);
      }
    };
  }, []);
  // floating ui
  const { refs, floatingStyles, context } = useFloating({
    placement: "bottom-start",
    middleware: [
      flip({
        fallbackPlacements: ["top-start", "bottom-start", "top-end", "bottom-end"],
      }),
      shift({
        padding: 8,
      }),
    ],
    open: isDropdownOpen,
    onOpenChange: (open) => {
      setIsDropdownOpen(open);
      if (!open) return;
      const { dom } = editor.view;
      hadCaretRef.current = dom.contains(dom.ownerDocument.activeElement);
      selectByHandle(editor, select, index);
    },
    whileElementsMounted: autoUpdate,
  });
  const click = useClick(context);
  const dismiss = useDismiss(context, { escapeKey: false });
  const role = useRole(context);
  const { getReferenceProps, getFloatingProps } = useInteractions([dismiss, click, role]);

  // The mounted panel owns the keyboard guard, including removal by table/readonly retirement.
  useEffect(() => {
    if (!isDropdownOpen) return;
    editor.commands.addActiveDropbarExtension(CORE_EXTENSIONS.TABLE);
    return () => {
      editor.commands.removeActiveDropbarExtension(CORE_EXTENSIONS.TABLE);
    };
  }, [editor, isDropdownOpen]);

  useEffect(() => {
    if (!isDropdownOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || isComposing(event)) return;
      // One that is pressed in something else is not the menu's: the command palette may lie over it. The text is nothing
      // else, nor is what is around it: a dialog has the focus once the palette is closed, and would close itself.
      const target = event.target as Node;
      const own = [refs.floating.current, refs.domReference.current, editor.view.dom];
      if (!target.contains(editor.view.dom) && !own.some((one) => one?.contains(target))) return;
      context.onOpenChange(false);
      const trigger = refs.domReference.current;
      if (trigger instanceof HTMLElement) trigger.focus();
      event.preventDefault();
      event.stopPropagation();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isDropdownOpen, context, editor, refs]);

  const handleChoose = (action: TableAction) => {
    const handle = refs.domReference.current;
    if (handle instanceof HTMLElement) endWithCaret(editor, handle, hadCaretRef.current);
    action(editor);
    context.onOpenChange(false);
  };

  const handleMouseDown = useCallback(
    (e: React.MouseEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      e.preventDefault();

      // Prevent multiple simultaneous drag operations
      // If there are already listeners attached, remove them first
      if (activeListenersRef.current.mouseup) {
        window.removeEventListener("mouseup", activeListenersRef.current.mouseup);
      }
      if (activeListenersRef.current.mousemove) {
        window.removeEventListener("mousemove", activeListenersRef.current.mousemove);
      }
      activeListenersRef.current.mouseup = undefined;
      activeListenersRef.current.mousemove = undefined;

      const table = selectByHandle(editor, select, index);
      const { selection } = editor.state;
      if (!table || !isCellSelection(selection)) return;

      const mouseAt = ({ clientX, clientY }: { clientX: number; clientY: number }) =>
        axis === "column" ? clientX : clientY;
      const tableSize = getTableSize(table, editor, axis);
      const move = getMove(table, selection, axis);
      const edges = getEdges(table, editor, axis);

      let dropLine = move.start;
      const start = mouseAt(e);
      const tableElement = editor.view.nodeDOM(table.pos);

      const dropMarker = tableElement instanceof HTMLElement ? getDropMarker(tableElement) : null;
      const dragMarker = tableElement instanceof HTMLElement ? getDragMarker(tableElement, axis) : null;

      const handleFinish = () => {
        window.removeEventListener("mouseup", handleFinish);
        window.removeEventListener("mousemove", handleMove);
        // Clear the ref
        activeListenersRef.current.mouseup = undefined;
        activeListenersRef.current.mousemove = undefined;
        if (!dropMarker || !dragMarker) return;
        hideMarker(dropMarker);
        hideMarker(dragMarker);

        // Show cell content by clearing decorations
        if (isCellSelection(editor.state.selection)) {
          showCellContent(editor);
        }

        if (dropLine !== move.start) {
          inWholeTable((state, dispatch) => {
            const selectedTable = findTable(state.selection);
            if (!selectedTable || !isCellSelection(state.selection)) return false;
            dispatch?.(moveSelected(editor, selectedTable, state.selection, axis, dropLine, state.tr));
            return true;
          })(editor.state, editor.view.dispatch);
        }
      };

      let preview: HTMLElement | undefined;

      const handleMove = (moveEvent: MouseEvent) => {
        if (!dropMarker || !dragMarker) return;
        const by = mouseAt(moveEvent) - start;
        dropLine = getDropLine(move, edges, by);
        preview ??= constructDragPreview(editor, editor.state.selection, table, axis);

        const size = edges[move.end] - edges[move.start];
        const at = Math.max(0, Math.min(edges[move.start] + by, tableSize - size));
        showDropMarker(dropMarker, axis, edges[dropLine]);
        showDragMarker(dragMarker, axis, { at, size, preview });
      };

      // Store references for cleanup
      activeListenersRef.current.mouseup = handleFinish;
      activeListenersRef.current.mousemove = handleMove;
      window.addEventListener("mouseup", handleFinish);
      window.addEventListener("mousemove", handleMove);
    },
    [axis, editor, index, select]
  );

  return (
    <>
      <div className={cn("absolute top-0 left-0 z-20 flex items-center justify-center", containerClassName)}>
        <button
          ref={refs.setReference}
          {...getReferenceProps()}
          aria-label={t(label)}
          type="button"
          tabIndex={CONTROL_TAB_INDEX}
          onMouseDown={handleMouseDown}
          className={cn(
            "rounded-sm border border-strong-1 bg-layer-1 transition-all duration-200 focus-visible:!opacity-100 focus-visible:outline-2 focus-visible:outline-accent-strong",
            buttonClassName,
            {
              "border-accent-strong bg-accent-primary !opacity-100": isDropdownOpen,
              "hover:bg-layer-1-hover": !isDropdownOpen,
            }
          )}
        >
          <MoreHorizontalOutline className={cn("size-4 text-primary", iconClassName)} />
        </button>
      </div>
      {isDropdownOpen && (
        <FloatingPortal>
          {/* Backdrop */}
          <FloatingOverlay className="z-30" lockScroll />
          <FloatingFocusManager context={context} returnFocus={false}>
            <div
              aria-label={t(label)}
              className="z-30 max-h-[90vh] w-[12rem] overflow-y-auto rounded-md border-[0.5px] border-strong bg-surface-1 px-2 py-2.5 shadow-raised-200"
              ref={refs.setFloating}
              {...getFloatingProps()}
              style={floatingStyles}
            >
              <TableAxisOptions axis={axis} onChoose={handleChoose} />
            </div>
          </FloatingFocusManager>
        </FloatingPortal>
      )}
    </>
  );
}
