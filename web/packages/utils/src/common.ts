/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { clsx } from "clsx";
import type { ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/** The design system's typographies, each a size and a weight: text-h1-semibold, text-body-md-regular. */
const isTypography = (value: string) =>
  /^(h[1-6]|body-(xs|sm|md)|caption-(xs|sm|md))-(regular|medium|semibold|bold)$/.test(value);

/** The design system's sizes, in pixels: text-13. */
const isFontSize = (value: string) => /^(9|10|11|12|13|14|16|18|20|24|28|32|40)$/.test(value);

/** tailwind-merge takes a text class it does not know for a color: it has to be told which are sizes. */
const twMerge = extendTailwindMerge({
  override: { classGroups: { "font-size": [{ text: [isFontSize, isTypography] }] } },
});

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));
