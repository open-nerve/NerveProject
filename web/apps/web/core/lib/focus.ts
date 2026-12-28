/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */

/** Whether nothing has the focus: the document's body has it. */
export const isFocusLost = () => document.activeElement === null || document.activeElement === document.body;

/** Whether what has the focus is out of reach: a browser takes the focus from there only at its next frame. */
export const isFocusStranded = () => isFocusLost() || !!document.activeElement?.closest("[inert]");

/**
 * The control that element, having had the focus, gives it back to: element itself; for anything in a menu (its panel,
 * or one of its items, which the pointer's press focuses, never the menu's button), which the menu takes away as it
 * closes, the menu's button, which the menu names (aria-labelledby, Headless UI's).
 */
export function controlOf(element: HTMLElement): HTMLElement | null {
  const menu = element.closest('[role="menu"]');
  return menu === null ? element : document.getElementById(menu.getAttribute("aria-labelledby") ?? "");
}
