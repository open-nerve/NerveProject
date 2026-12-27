/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useEffect } from "react";
import type { Issue } from "@nerve/api-client";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";

/**
 * The work item that the form has as its parent: as the tab holds it, else once its own read has given it. That read
 * only names it in the form, which neither waits for it nor says that nerve refused it.
 */
export function useParentIssue(
  workspaceSlug: string,
  projectId: string | null,
  parentId: string | null | undefined
): Issue | undefined {
  const { getIssueById, fetchIssueCore } = useIssueDetail().issue;
  const parent = parentId ? getIssueById(parentId) : undefined;
  const missing = parent ? undefined : parentId;
  useEffect(() => {
    if (projectId && missing) fetchIssueCore(workspaceSlug, projectId, missing).catch(() => {});
  }, [fetchIssueCore, workspaceSlug, projectId, missing]);
  return parent;
}
