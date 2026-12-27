/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useContext } from "react";
import { leavesNothing, useLeaveConfirmation } from "@/components/common/leave-guard";
import { StoreContext } from "@/hooks/store/store-context";

/**
 * Has a sign-out wait for the user's changes that nerve has yet to answer, and the browser ask before the tab is closed.
 * They are of no view: wherever the user goes in the app, they go on.
 */
export function UnansweredChangesGuard() {
  useLeaveConfirmation(useContext(StoreContext).issue.unanswered, leavesNothing);
  return null;
}
