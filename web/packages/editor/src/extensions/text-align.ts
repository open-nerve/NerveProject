/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { TextAlign } from "@tiptap/extension-text-align";

export const TEXT_ALIGNMENTS = ["left", "center", "right"] as const;

export type TTextAlign = (typeof TEXT_ALIGNMENTS)[number];

export const CustomTextAlignExtension = TextAlign.configure({
  alignments: [...TEXT_ALIGNMENTS],
  types: ["heading", "paragraph"],
});
