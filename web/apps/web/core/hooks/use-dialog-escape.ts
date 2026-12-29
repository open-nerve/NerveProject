/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useOwnDialog } from "@nerve/ui";
import useKeypress from "./use-keypress";

/**
 * Hears Escape for the dialog that the caller is drawn in, where that is to close it but its backdrop is not. One
 * pressed in another dialog is that one's alone: the command palette, or a question, open over this one.
 */
export function useDialogEscape(onEscape: () => void): void {
  const own = useOwnDialog();
  useKeypress("Escape", ({ target }) => {
    const pressedIn = target instanceof Element ? target.closest('[role="dialog"]') : null;
    if (own && pressedIn && pressedIn !== own.element) return;
    onEscape();
  });
}
