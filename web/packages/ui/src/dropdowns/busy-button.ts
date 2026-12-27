/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { KeyboardEvent } from "react";

/**
 * What the button of a select or a menu says while a change made by it is on its way (busy): it takes no press, and
 * keeps the keyboard's focus, which the native disabled would take from it. Headless UI prevents each press of a button
 * that says aria-disabled, and each key: Tab too, which is to move on.
 */
export function busyButtonProps(busy: boolean) {
  if (!busy) return {};
  return {
    "aria-busy": true,
    "aria-disabled": true,
    onKeyDownCapture: (event: KeyboardEvent) => {
      if (event.key === "Tab") event.stopPropagation();
    },
  };
}
