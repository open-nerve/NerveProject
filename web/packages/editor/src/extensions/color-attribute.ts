/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// constants
import { COLORS_LIST } from "@/constants/common";

// The colours of CSS that the server keeps in an attribute, and how long it lets one be (colors and maxColor in the issue
// module's content adapter).
const MAX_LENGTH = 64;
const CSS_COLOR = /^(?:#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})|[a-z]+|(?:rgb|hsl)a?\([\d.,% /]+\))$/i;

/**
 * Whether a value is a colour, a key of the palette or one of CSS. It is written into a style as it is, so it has to be a
 * colour and no more. The server keeps nothing else either.
 */
export const isColor = (value: unknown): value is string =>
  typeof value === "string" &&
  value.length <= MAX_LENGTH &&
  (CSS_COLOR.test(value) || COLORS_LIST.some(({ key }) => key === value));

/** The colour that an attribute holds, and null when it holds anything else. */
export const readColor = (element: HTMLElement, name: string): string | null => {
  const value = element.getAttribute(name)?.trim();
  return isColor(value) ? value : null;
};

export const colorAttribute = (name: string) => ({
  default: null,
  parseHTML: (element: HTMLElement) => readColor(element, name),
});
