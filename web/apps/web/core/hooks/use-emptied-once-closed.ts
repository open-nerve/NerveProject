/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useEffect } from "react";

/** Longer than a dialog's leave transition (ModalCore's, 200 ms), through which it still shows its form. */
const GONE_MS = 350;

/** Empties the form of a dialog that stays mounted once the dialog has gone; opened again before, it keeps its form. */
export function useEmptiedOnceClosed(isOpen: boolean, empty: () => void) {
  useEffect(() => {
    if (isOpen) return;
    const timer = setTimeout(empty, GONE_MS);
    return () => clearTimeout(timer);
  }, [isOpen, empty]);
}
