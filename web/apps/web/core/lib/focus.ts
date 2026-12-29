/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { isOutOfReach } from "@nerve/utils";

/** Whether nothing has the focus: the document's body has it. */
export const isFocusLost = () => document.activeElement === null || document.activeElement === document.body;

/** Whether what has the focus is out of reach: a browser takes the focus from there only at its next frame. */
export const isFocusStranded = () => isFocusLost() || isOutOfReach(document.activeElement ?? document.body);

/**
 * Gives the focus to the control that selector finds, at the next frame: once what had it has closed, or is out of
 * reach. A control that has taken it by then keeps it.
 */
export function focusIfStranded(selector: string): void {
  requestAnimationFrame(() => {
    if (isFocusStranded()) document.querySelector<HTMLElement>(selector)?.focus();
  });
}

/**
 * Whether the event's target is in an open dialog, menu or list. Escape, which closes that one, and the keys that type a
 * character are its own (a menu goes to the item so named): the page behind it takes none of them.
 */
export const isInOverlay = (target: EventTarget | null) =>
  target instanceof Element && target.closest('[role="dialog"], [role="menu"], [role="listbox"]') !== null;

/**
 * The control that element, having had the focus, gives it back to: element itself; for anything in a menu (its panel,
 * or one of its items, which the pointer's press focuses, never the menu's button), which the menu takes away as it
 * closes, the menu's button, which the menu names (aria-labelledby, Headless UI's).
 */
export function controlOf(element: HTMLElement): HTMLElement | null {
  const menu = element.closest('[role="menu"]');
  return menu === null ? element : document.getElementById(menu.getAttribute("aria-labelledby") ?? "");
}

/**
 * Hands the focus that from has on to what to gives, once React has drawn; not once the user has gone from there, to
 * another control, or to none while from is there still. An element that is no stop of the keyboard's is given it too,
 * and is none after that either. What to gives only later, as a row drawn once it comes into sight, is waited for some
 * frames. A stop is scrolled to, unless options say otherwise.
 */
export function handFocus(from: Element, to: () => Element | null | undefined, options?: FocusOptions): void {
  const land = (frames: number) => {
    if (from.isConnected ? document.activeElement !== from : !isFocusLost()) return;
    const next = to();
    if (!(next instanceof HTMLElement)) {
      if (frames > 0) requestAnimationFrame(() => land(frames - 1));
      return;
    }
    const isStop = next.tabIndex >= 0 || next.hasAttribute("tabindex");
    if (!isStop) {
      next.tabIndex = -1;
      next.addEventListener("blur", () => next.removeAttribute("tabindex"), { once: true });
    }
    next.focus({ preventScroll: !isStop, ...options });
  };
  queueMicrotask(() => land(20));
}

/**
 * Where the focus goes on to from the button of a list's next page: asked as that is read, it gives, once the page is
 * in, the first of the rows that came, or what control selects in it.
 */
export type Onward = () => () => Element | null | undefined;
export const toFirstNew =
  (rows: () => ArrayLike<Element> | undefined, control?: string): Onward =>
  () => {
    const held = rows()?.length ?? 0;
    return () => {
      const row = rows()?.[held];
      return control === undefined ? row : row?.querySelector(control);
    };
  };
