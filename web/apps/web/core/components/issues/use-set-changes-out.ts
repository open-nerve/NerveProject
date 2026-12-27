/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useIssueDetail } from "@/hooks/store/use-issue-detail";

/**
 * The labels, the people and the modules whose change on the work item is on its way (IssueWrites.changeIssue): each
 * waits in the dropdowns wherever the work item is drawn, and no other does. The caller is an observer.
 */
export const useSetChangesOut = (issueId: string): ReadonlySet<string> =>
  useIssueDetail().rootIssueStore.sends.of(issueId);
