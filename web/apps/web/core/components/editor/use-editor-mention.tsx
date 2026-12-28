/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useCallback, useLayoutEffect, useMemo, useRef } from "react";
import { ProfileAvatar } from "@/components/assets/profile-image";
import type { Workspace } from "@nerve/api-client";
import type { TMentionScope, TMentionSearch } from "@nerve/editor";
import { usePermissionIdentity } from "@/hooks/use-permission-identity";
import { usePermissionScope } from "@/hooks/use-permission-scope";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { isMemberOrAdmin } from "@/lib/permissions";
import type { IMemberRootStore } from "@/store/member";

type Args = { workspaceSlug: string; projectId?: string; editable: boolean; members: IMemberRootStore };

/**
 * Suggestions read native directories, once for each list that opens; the editor's captured callback follows the current
 * host.
 */
export function useEditorMention({ workspaceSlug, projectId, editable, members }: Args) {
  const { rootIssueStore: root } = useIssueDetail();
  const scope = usePermissionScope(workspaceSlug, projectId, "editor-mentions", !projectId);
  const permissionIdentity = usePermissionIdentity(workspaceSlug, projectId, { member: !projectId });
  const latestScope = useRef(scope);
  const listeners = useMemo(() => new Set<() => void>(), []);
  const mentionScope = useMemo<TMentionScope>(
    () => ({
      capture: () => latestScope.current(),
      subscribe: (listener) => {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
    }),
    [listeners]
  );
  useLayoutEffect(() => {
    latestScope.current = editable ? scope : () => () => false;
    return () => {
      for (const listener of listeners) listener();
    };
  }, [scope, permissionIdentity, editable, listeners]);
  const owner = useMemo(() => ({ active: false, request: 0, scope, editable, members }), [scope, editable, members]);
  useLayoutEffect(() => {
    owner.active = true;
    return () => {
      owner.active = false;
    };
  }, [owner]);
  const openCurrent = useCallback((): TMentionSearch => {
    const readDirectory = async (workspace: Workspace) => {
      const [workspaceMembers, projectMembers] = await Promise.all([
        owner.members.workspace.fetchWorkspaceMembers(workspace),
        projectId ? owner.members.project.fetchProjectMembers(projectId) : undefined,
      ]);
      if (!workspaceMembers || (projectId && !projectMembers)) throw new Error("Member directory read was superseded");
      return Object.values(workspaceMembers)
        .filter((row) => row.is_active && (!projectId || !!projectMembers?.[row.member.id]))
        .map((row) => row.member);
    };
    // who can be mentioned, read as the list is first asked for some; again if that fails
    let directory: ReturnType<typeof readDirectory> | undefined;
    const membersOf = (workspace: Workspace) =>
      (directory ??= readDirectory(workspace).catch((error: unknown) => {
        directory = undefined;
        throw error;
      }));
    return async (query) => {
      if (!owner.editable) return [];
      const request = ++owner.request;
      const inScope = owner.scope();
      const current = () => owner.active && request === owner.request && inScope();
      const workspace = root.rootStore.workspaceRoot.getWorkspaceBySlug(workspaceSlug);
      if (!current() || !workspace || (!projectId && !isMemberOrAdmin(workspace.role))) throw new SessionChangedError();
      const project = projectId ? root.rootStore.projectRoot.project.getProjectById(projectId) : undefined;
      if (projectId && project?.workspace_id !== workspace.id) throw new SessionChangedError();
      try {
        const listed = await membersOf(workspace);
        if (!current()) throw new SessionChangedError();
        const normalized = query.toLocaleLowerCase();
        const users = listed.filter((user) => user.display_name.toLocaleLowerCase().includes(normalized)).slice(0, 5);
        if (!users.length) return [];
        return [
          {
            key: "users",
            i18n_title: "editor.suggestions.users",
            items: users.map((user) => ({
              id: user.id,
              entity_identifier: user.id,
              entity_name: "user_mention",
              title: user.display_name,
              icon: (
                <ProfileAvatar
                  alt={user.display_name}
                  fallback={user.display_name[0]?.toUpperCase()}
                  source={{ kind: "member", workspaceID: workspace.id, memberID: user.id }}
                  size="xs"
                />
              ),
            })),
          },
        ];
      } catch (error) {
        if (!current()) throw new SessionChangedError();
        throw error;
      }
    };
  }, [owner, root, workspaceSlug, projectId]);
  // TipTap retains the initial extension options. Preserve its callback identity without retaining an old scope.
  const current = useRef(openCurrent);
  useLayoutEffect(() => {
    current.current = openCurrent;
  }, [openCurrent]);
  return { openMentions: useCallback(() => current.current(), []), mentionScope };
}
