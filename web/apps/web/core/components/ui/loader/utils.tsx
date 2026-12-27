/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

const NAME_WIDTHS = ["w-32", "w-52", "w-72"];

/** The width of the block that stands for the name in a placeholder's row: one of three, by the row's place. */
export const nameWidth = (rowIndex: number) => NAME_WIDTHS[rowIndex % NAME_WIDTHS.length];
