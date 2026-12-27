/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// extensions
import type { Axis } from "@/extensions/table/table/utilities/helpers";

export const MARKER_CONTAINER_CLASS = "table-drag-marker-container";
export const DROP_MARKER_CLASS = "table-drop-marker";
export const DRAG_MARKER_CLASS: Record<Axis, string> = {
  column: "table-col-drag-marker",
  row: "table-row-drag-marker",
};

const DROP_MARKER_THICKNESS = 2;

/** A marker of the table in this frame. A table in one of its cells has markers of its own, which come first in the page. */
const getMarker = (tableElement: HTMLElement, markerClass: string): HTMLElement | null =>
  tableElement.querySelector(`:scope > table > .${MARKER_CONTAINER_CLASS} > .${markerClass}`);

/** The line where what is dragged would go to. */
export const getDropMarker = (tableElement: HTMLElement): HTMLElement | null =>
  getMarker(tableElement, DROP_MARKER_CLASS);

/** What holds the copy of the columns or the rows that are dragged. */
export const getDragMarker = (tableElement: HTMLElement, axis: Axis): HTMLElement | null =>
  getMarker(tableElement, DRAG_MARKER_CLASS[axis]);

export const hideMarker = (element: HTMLElement): void => element.classList.add("hidden");

/** Shows the line around an edge of the columns, over all of their height, or of the rows, over all of their width. */
export const showDropMarker = (element: HTMLElement, axis: Axis, edge: number): void => {
  Object.assign(
    element.style,
    axis === "column"
      ? { top: "0", left: `${edge - DROP_MARKER_THICKNESS}px`, width: `${DROP_MARKER_THICKNESS}px`, height: "100%" }
      : { top: `${edge - DROP_MARKER_THICKNESS / 2}px`, left: "0", width: "100%", height: `${DROP_MARKER_THICKNESS}px` }
  );
  element.classList.remove("hidden");
};

/** Shows the copy where it is dragged to: so far from the table's side, and as wide or as high as what it is of. */
export const showDragMarker = (
  element: HTMLElement,
  axis: Axis,
  { at, size, preview }: { at: number; size: number; preview: HTMLElement | undefined }
): void => {
  Object.assign(
    element.style,
    axis === "column" ? { left: `${at}px`, width: `${size}px` } : { top: `${at}px`, height: `${size}px` }
  );
  element.classList.remove("hidden");
  if (preview) element.replaceChildren(preview.cloneNode(true));
};
