/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { createContext, useContext } from "react";
import type { AutosaveRetention } from "@/components/editor/autosave-retention";
import type { IssueDetailInputState } from "@/components/issues/detail-input-state";
export const IssueDetailInputContext = createContext<IssueDetailInputState | undefined>(undefined);
/** Optional for what is also drawn outside a detail. */
export function useIssueDetailInput() {
  return useContext(IssueDetailInputContext);
}
function useKept(): IssueDetailInputState {
  const inputs = useIssueDetailInput();
  if (inputs === undefined) throw new Error("What a detail keeps is drawn within IssueDetailHost");
  return inputs;
}
/** The title or the description as its detail's host keeps it: only a detail draws them. */
export const useIssueDetailText = (key: "title" | "description"): AutosaveRetention<string> => useKept().slot(key);
/** The comment being written, or the edit of one, as its detail's host keeps it: only a detail draws them. */
export const useIssueDetailForm = (key: string): ReturnType<IssueDetailInputState["form"]> => useKept().form(key);
