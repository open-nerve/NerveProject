/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { SWRResponse } from "swr";
import type { WorkspaceMember } from "@nerve/api-client";
// hooks
import { useMember } from "@/hooks/store/use-member";
import { useWorkspace } from "@/hooks/store/use-workspace";
import { useWorkspaceMembersFetch } from "@/hooks/use-workspace-members-fetch";
// lib
import { allows } from "@/lib/permissions";
import { useSessionSWR } from "@/lib/use-session-swr";

/**
 * The fetches of a workspace's members settings (M3 design 7.1: a page fetches what its caller may read): the
 * members, as every page of the workspace has them (useWorkspaceMembersFetch); the invitations for an admin alone, as
 * nerve shows them to no one else. The caller's role is the one his workspaces list gives (Workspace.role). Gives the
 * members' read.
 */
export function useMembersSettingsFetch(
  workspaceSlug: string | undefined
): SWRResponse<Record<string, WorkspaceMember> | undefined> {
  const { getWorkspaceBySlug } = useWorkspace();
  const {
    workspace: { fetchWorkspaceMemberInvitations },
  } = useMember();
  const workspace = workspaceSlug === undefined ? null : getWorkspaceBySlug(workspaceSlug);
  const members = useWorkspaceMembersFetch(workspace);
  useSessionSWR(
    workspace && allows("workspace_invitation.list", workspace.role)
      ? ["WORKSPACE_INVITATIONS", workspace.id, workspace.slug]
      : null,
    (id, slug) => fetchWorkspaceMemberInvitations({ id, slug })
  );
  return members;
}
