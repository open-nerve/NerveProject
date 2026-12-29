/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useOwnDialog } from "@nerve/ui";
import useKeypress from "./use-keypress";

/**
 * Hears Escape for what closes on it with what the user wrote: a dialog's form, where its backdrop is not to close it,
 * or a form of the page. One pressed in another dialog is that one's alone: the command palette, or a question, open
 * over it.
 */
export function useOwnEscape(onEscape: () => void): void {
  const own = useOwnDialog();
  useKeypress("Escape", ({ target }) => {
    const pressedIn = target instanceof Element ? target.closest('[role="dialog"]') : null;
    if (pressedIn && pressedIn !== own?.element) return;
    onEscape();
  });
}
