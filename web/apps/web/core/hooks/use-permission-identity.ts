/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useIssueDetail } from "@/hooks/store/use-issue-detail";

/**
 * Names the caller's permission in a workspace, and in a project of it (in every one, without a project), as it is now:
 * another name once it changed (PermissionReads.identity, which says what member adds). For the key of what is to begin
 * anew then: a read of SWR's, or a component with what was typed into it. What asks later whether the permission is
 * still the one it was, after a wait, asks usePermissionScope instead. The caller observes it (observer).
 */
export function usePermissionIdentity(
  workspaceSlug: string | undefined,
  projectId: string | undefined,
  { member = false }: { member?: boolean } = {}
): string {
  const { rootIssueStore: root } = useIssueDetail();
  const workspace = workspaceSlug ? root.rootStore.workspaceRoot.getWorkspaceBySlug(workspaceSlug) : undefined;
  return root.permissionReads.identity(workspace?.id, projectId ? [projectId] : [], member);
}
