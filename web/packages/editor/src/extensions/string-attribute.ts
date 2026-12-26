/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */

/**
 * An attribute that is text, whatever it says. Left to itself, TipTap reads "007" as the number 7 and "true" as a
 * boolean, and the document is saved with another address or caption than it was opened with.
 */
export const stringAttribute = (name: string) => ({
  default: null,
  parseHTML: (element: HTMLElement) => element.getAttribute(name),
});
