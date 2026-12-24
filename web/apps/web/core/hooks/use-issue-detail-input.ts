/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { createContext, useContext } from "react";
import type { AutosaveRetention } from "@/components/editor/autosave-retention";
import type { IssueDetailInputState } from "@/components/issues/detail-input-state";
export const IssueDetailInputContext = createContext<IssueDetailInputState | undefined>(undefined);
/** Optional for reusable editors outside a detail; those keep their original local lifetime. */
export function useIssueDetailInput() {
  return useContext(IssueDetailInputContext);
}
/** The title or the description as its detail's host keeps it: only a detail draws them. */
export function useIssueDetailText(key: "title" | "description"): AutosaveRetention<string> {
  const inputs = useIssueDetailInput();
  if (inputs === undefined) throw new Error("useIssueDetailText must be used within IssueDetailHost");
  return inputs.slot(key);
}
