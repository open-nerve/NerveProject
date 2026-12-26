/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */

/**
 * The parts of the page that a screen reader may keep from its user for now: those marked as busy, which JAWS leaves out
 * until they are no longer. A button that is busy says so of itself, and hides nothing else.
 */
export const withheld = (): Element[] =>
  [...document.querySelectorAll('[aria-busy="true"]')].filter((part) => !part.matches("button"));
