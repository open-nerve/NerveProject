/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// hooks
import { useProject } from "@/hooks/store/use-project";
import { useWorkspace } from "@/hooks/store/use-workspace";
// lib
import type { PageRead } from "@/lib/page-read";
import { useSessionSWR } from "@/lib/use-session-swr";

/**
 * The projects page's own fetch as it mounts (M3 design 7.1): once the caller's list has the address's workspace, its
 * archived projects, keyed by its id, from its slug's address; none for a workspace not his. Its projects that are not
 * archived are the fetch of every page of the workspace (useWorkspaceFetch); the page shows its projects once both
 * lists are there (filteredProjectIds). The home's Recents make the same fetch while they want it (wanted; M8 P5 spec
 * §2.9): a caller calls the hook on every render, and none is fetched while it is false.
 */
export function useArchivedProjectsFetch(workspaceSlug: string | undefined, wanted = true): PageRead {
  const { getWorkspaceBySlug } = useWorkspace();
  const { fetchArchivedProjects } = useProject();
  const workspace = workspaceSlug === undefined ? null : getWorkspaceBySlug(workspaceSlug);
  return useSessionSWR(wanted && workspace ? ["ARCHIVED_PROJECTS", workspace.id, workspace.slug] : null, (id, slug) =>
    fetchArchivedProjects({ id, slug })
  );
}
