/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { createContext, useContext, useLayoutEffect } from "react";
import type { IssueDetailInputState } from "./detail-input-state";
export const IssueDetailInputContext = createContext<IssueDetailInputState | undefined>(undefined);
/** What the host of a detail keeps of its input: only a detail draws what reads it. */
export function useIssueDetailInput(): IssueDetailInputState {
  const inputs = useContext(IssueDetailInputContext);
  if (inputs === undefined) throw new Error("What a detail keeps is drawn within IssueDetailHost");
  return inputs;
}
/** The title or the description as its host keeps it. */
export const useIssueDetailText = (key: "title" | "description"): ReturnType<IssueDetailInputState["slot"]> =>
  useIssueDetailInput().slot(key);
/** The comment being written, or the edit of one, as its host keeps it. */
export const useIssueDetailForm = (key: string): ReturnType<IssueDetailInputState["form"]> =>
  useIssueDetailInput().form(key);
/** Has the input kept count the files on their way to it, which end with this body. */
export function useAwaitedFiles(kept: { awaitFiles: (awaiting: boolean) => void }, awaiting: boolean) {
  useLayoutEffect(() => {
    if (!awaiting) return;
    kept.awaitFiles(true);
    return () => kept.awaitFiles(false);
  }, [kept, awaiting]);
}
