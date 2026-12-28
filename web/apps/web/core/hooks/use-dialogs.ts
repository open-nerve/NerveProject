/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useCallback, useState } from "react";

/**
 * The dialogs a page or a list has for what it shows, one open at a time: which one, and what it is of. A row that asks
 * for one (open) has none of its own, so the dialog stays though what it does takes the row away. Closed, a dialog
 * keeps what it was of (subject) while it fades out. open is the same function for the component's lifetime.
 */
export function useDialogs<Dialog extends string, Subject>() {
  const [shown, setShown] = useState<{ dialog: Dialog; subject: Subject; open: boolean }>();
  const open = useCallback((dialog: Dialog, subject: Subject) => setShown({ dialog, subject, open: true }), []);
  return {
    subject: shown?.subject,
    open,
    close: () => setShown((current) => current && { ...current, open: false }),
    isOpen: (dialog: Dialog) => shown?.open === true && shown.dialog === dialog,
  };
}
