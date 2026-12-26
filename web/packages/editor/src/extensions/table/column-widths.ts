/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// local imports
import { DEFAULT_COLUMN_WIDTH } from "./table";

/** The width of each column that a cell spans, and 0 for one without a width of its own. */
export const columnWidthsAttribute = {
  default: [DEFAULT_COLUMN_WIDTH],
  parseHTML: (cell: HTMLElement) => {
    const widths = cell.getAttribute("colwidth");
    return widths ? widths.split(",").map((width) => parseInt(width, 10) || 0) : null;
  },
};
