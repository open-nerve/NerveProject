/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useCallback } from "react";
import { useParams } from "react-router";
import { EUserPermissions, EUserPermissionsLevel } from "@nerve/constants";
import type { TListPageType } from "@nerve/types";
import { useIssues } from "@/hooks/store/use-issues";
import { useUserPermissions } from "@/hooks/store/user";

/**
 * What the caller may do in a list page's list, by their role in each work item's project: to be called in what draws
 * the list, or a row of it, which is drawn again as a role changes. Nothing in a list that is read-only (its page's
 * useReadOnly, LIST_PAGE_PARTS).
 */
export function useListEditing(storeType: TListPageType, readOnly: boolean) {
  const { workspaceSlug, projectId } = useParams();
  const { allowPermissions } = useUserPermissions();
  const { enableInlineEditing, enableIssueCreation } = useIssues(storeType).issues.viewFlags;

  const mayWrite = useCallback(
    (project: string | undefined) =>
      !!workspaceSlug &&
      !!project &&
      allowPermissions(
        [EUserPermissions.ADMIN, EUserPermissions.MEMBER],
        EUserPermissionsLevel.PROJECT,
        workspaceSlug,
        project
      ),
    [allowPermissions, workspaceSlug]
  );
  /** Whether a row's properties may be changed, by its project; the route's, for a row of none. */
  const canEditProperties = useCallback(
    (project: string | undefined) => !readOnly && enableInlineEditing && mayWrite(project || projectId),
    [enableInlineEditing, mayWrite, projectId, readOnly]
  );
  const writesHere = !readOnly && mayWrite(projectId);
  return {
    /** Whether the caller writes in the route's project. */
    writesHere,
    /** Whether a new work item may be made from the list. */
    canCreate: writesHere && enableIssueCreation,
    canEditProperties,
  };
}
