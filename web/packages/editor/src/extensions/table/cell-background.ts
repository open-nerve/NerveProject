/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// constants
import { COLORS_LIST } from "@/constants/common";

/**
 * The declaration that gives a cell its background. A palette colour needs none: the cell stores its key, which the
 * server keeps, and styles/table.css gives the key the colour of the current theme. Any other value is a colour itself.
 */
export const cellBackgroundStyle = (background: string | null): string =>
  COLORS_LIST.some((color) => color.key === background) ? "" : `background-color: ${background};`;
