/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { createContext, useContext } from "react";
import type { AutosaveRetention } from "@/components/editor/autosave-retention";
import type { IssueDetailInputState } from "@/components/issues/detail-input-state";
export const IssueDetailInputContext = createContext<IssueDetailInputState | undefined>(undefined);
/** What the host of a detail keeps of its input: only a detail draws what reads it. */
export function useIssueDetailInput(): IssueDetailInputState {
  const inputs = useContext(IssueDetailInputContext);
  if (inputs === undefined) throw new Error("What a detail keeps is drawn within IssueDetailHost");
  return inputs;
}
/** The title or the description as its host keeps it. */
export const useIssueDetailText = (key: "title" | "description"): AutosaveRetention<string> =>
  useIssueDetailInput().slot(key);
/** The comment being written, or the edit of one, as its host keeps it. */
export const useIssueDetailForm = (key: string): ReturnType<IssueDetailInputState["form"]> =>
  useIssueDetailInput().form(key);
