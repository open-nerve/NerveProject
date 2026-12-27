/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
export const DEFAULT_COLUMN_WIDTH = 150;

/** The width of each column that a cell spans, and 0 for one without a width of its own. */
export const columnWidthsAttribute = {
  default: [DEFAULT_COLUMN_WIDTH],
  parseHTML: (cell: HTMLElement) => {
    const widths = cell.getAttribute("colwidth");
    return widths ? widths.split(",").map((width) => parseInt(width, 10) || 0) : null;
  },
};
