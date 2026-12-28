/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Workspace } from "@nerve/api-client";
// hooks
import { useProject } from "@/hooks/store/use-project";
import { useProjectState } from "@/hooks/store/use-project-state";
import { useWorkspace } from "@/hooks/store/use-workspace";
import type { ShellReads } from "@/hooks/use-shell-reads";
import { useWorkspaceMembersFetch } from "@/hooks/use-workspace-members-fetch";
import { useWorkspacesFetch } from "@/hooks/use-workspaces-fetch";
// lib
import { isDenied } from "@/lib/api-error";
import { pageRead } from "@/lib/page-read";
import { useSessionSWR } from "@/lib/use-session-swr";

/**
 * What WorkspaceAuthWrapper shows for the address's workspace (M3 design 8.3): that nerve cannot be reached, with a
 * retry; a wait for the caller's workspaces; that the workspace is not found, whether it does not exist or he is not
 * a member of it (and whether he has others); or its pages.
 */
export type WorkspaceAccess =
  | { kind: "unavailable"; retry: () => void }
  | { kind: "loading" }
  | { kind: "not-found"; hasWorkspaces: boolean }
  | { kind: "ready"; workspace: Workspace; reads: ShellReads };

/**
 * The workspace side of what a page of a workspace fetches as it mounts (M3 design 3.1, 7.1), and the one decision
 * whether the address's workspace is the caller's: his workspaces, which decide it; once his list has it, its members,
 * his navigation settings in it, its projects that are not archived and the states of those he is a member of. Gives
 * what the wrapper shows: a list held that has the address's workspace stands when nerve cannot give it again; and those
 * directories' reads, which the pages inside say failed (useShellReads).
 */
export function useWorkspaceFetch(workspaceSlug: string | undefined): WorkspaceAccess {
  const {
    workspaces,
    getWorkspaceBySlug,
    preferences: { fetchPreferences },
  } = useWorkspace();
  const { fetchProjects } = useProject();
  const { fetchWorkspaceStates } = useProjectState();
  const listed = useWorkspacesFetch();
  // the address's workspace is the caller's once his list has it
  const workspace = workspaceSlug === undefined ? null : getWorkspaceBySlug(workspaceSlug);
  const members = useWorkspaceMembersFetch(workspace);
  const preferences = useSessionSWR(workspace && ["WORKSPACE_PREFERENCES", workspace.id, workspace.slug], (id, slug) =>
    fetchPreferences({ id, slug })
  );
  const projects = useSessionSWR(workspace && ["PROJECTS", workspace.id, workspace.slug], (id, slug) =>
    fetchProjects({ id, slug })
  );
  const states = useSessionSWR(workspace && ["WORKSPACE_STATES", workspace.id, workspace.slug], (id, slug) =>
    fetchWorkspaceStates({ id, slug })
  );
  const reads: ShellReads = {
    workspaceMembers: pageRead(members),
    workspacePreferences: pageRead(preferences),
    projects: pageRead(projects),
    workspaceStates: pageRead(states),
  };
  if (workspace !== null && !isDenied(listed.error)) return { kind: "ready", workspace, reads };
  if (listed.error) return { kind: "unavailable", retry: () => void listed.mutate() };
  if (workspaces === undefined) return { kind: "loading" };
  return { kind: "not-found", hasWorkspaces: workspaces.length > 0 };
}
