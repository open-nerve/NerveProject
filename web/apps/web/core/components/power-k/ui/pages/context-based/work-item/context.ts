/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useParams } from "react-router";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { usePermissionIdentity } from "@/hooks/use-permission-identity";
import { usePermissionScope } from "@/hooks/use-permission-scope";

/** UI lifetime and current canonical reads; permissions and the write queue remain on IssueRootStore. */
export function useWorkItemCommandContext() {
  const { workspaceSlug = "", workItem = "" } = useParams();
  const { rootIssueStore: root } = useIssueDetail();
  const workspace = root.rootStore.workspaceRoot.getWorkspaceBySlug(workspaceSlug);
  const id = root.issues.getIssueIdByIdentifier(workItem);
  const issue = id ? root.issues.getIssueById(id) : undefined;
  const projectId = issue?.project_id;
  const identity = usePermissionIdentity(workspaceSlug, projectId, { member: true });
  const capture = usePermissionScope(workspaceSlug, projectId, JSON.stringify([workItem, id, identity]), true);
  const read = () => {
    if (!workspace || !id) return undefined;
    const held = root.issues.getIssueById(id);
    if (!held || held.workspace_id !== workspace.id || held.project_id !== projectId) return undefined;
    const project = root.rootStore.projectRoot.project.getProjectById(held.project_id);
    if (!project || project.workspace_id !== workspace.id) return undefined;
    const { permission } = root.rootStore.user;
    return {
      issue: held,
      project,
      workspaceSlug,
      canEdit: !held.archived_at && permission.canWriteIssue(workspaceSlug, held),
      canDelete: permission.canDeleteIssue(workspaceSlug, held),
    };
  };
  return { root, read, capture };
}
export type WorkItemCommandContext = ReturnType<typeof useWorkItemCommandContext>;
