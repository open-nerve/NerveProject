/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useCallback, useLayoutEffect, useMemo } from "react";
import { useSession } from "@/hooks/store/use-session";
import { useWorkspace } from "@/hooks/store/use-workspace";
import { useUserPermissions } from "@/hooks/store/user";
import type { OwnRole } from "@/store/permission-reads";

/**
 * Asked before a read or a change, gives what tells afterwards whether what the caller draws is still there, for the
 * same key, and the user's permission in the workspace and the project still the one it was. It owns the lifetime of the
 * UI alone: permission facts and their ABA watermark belong to the session (SessionStore).
 */
export function usePermissionScope(
  workspaceSlug: string,
  project: string | undefined,
  key: string,
  member: OwnRole = false
): () => () => boolean {
  const session = useSession();
  const { getWorkspaceBySlug } = useWorkspace();
  const { getProjectRoleByWorkspaceSlugAndProjectId } = useUserPermissions();
  const owner = useMemo(
    () => ({ active: false, epoch: 0, session, workspaceSlug, project, key, member }),
    [session, workspaceSlug, project, key, member]
  );
  useLayoutEffect(() => {
    owner.active = true;
    owner.epoch += 1;
    return () => {
      owner.active = false;
    };
  }, [owner]);
  return useCallback(() => {
    if (!owner.active || !session.active) return () => false;
    const epoch = owner.epoch;
    const workspace = getWorkspaceBySlug(workspaceSlug);
    const permitted = session.permissionReads.since(workspace?.id, project ? [project] : [], member);
    // A successful delete invalidates reads itself; that is not a change of the UI's permission or host.
    return () =>
      owner.active &&
      owner.epoch === epoch &&
      session.active &&
      !!workspace &&
      permitted() &&
      (!project || getProjectRoleByWorkspaceSlugAndProjectId(workspaceSlug, project) !== undefined);
  }, [owner, session, getWorkspaceBySlug, getProjectRoleByWorkspaceSlugAndProjectId, workspaceSlug, project, member]);
}
