/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { RecentVisit } from "@nerve/api-client";
// components
import { useArchivedProjectsFetch } from "@/components/projects/use-archived-projects-fetch";
// hooks
import { useProject } from "@/hooks/store/use-project";
import { useWorkspace } from "@/hooks/store/use-workspace";

/**
 * The archived projects of the home's Recents whose states the widget reads (M8 P5 spec §2.9 item 3, R6; the owner's
 * (c) of 2026-12-10), the same hooks on every render. It waits for the address's workspace's projects that are not
 * archived (by its id, getWorkspaceBySlug's: not the router store's current workspace, which follows the address a
 * render late): their states are the workspace's catalog's, and until that list is answered it reads nothing. Then a
 * row whose project the list leaves out, a work item's or a project's, has the workspace's archived projects read,
 * once, by the projects page's key (useArchivedProjectsFetch, wanted); of those, the ones the caller is a member of
 * (member_role, as nerve answered it: never a project he sees and is no member of) are given, by id, once each, in
 * order. Nothing for a route that names no workspace of the caller's, or before the Recents are answered.
 */
export function useArchivedMemberProjects(
  workspaceSlug: string | undefined,
  visits: readonly RecentVisit[] | undefined
): string[] {
  const { getWorkspaceBySlug } = useWorkspace();
  const { getProjectById, unarchivedProjectIdsOf } = useProject();
  const workspace = workspaceSlug === undefined ? null : getWorkspaceBySlug(workspaceSlug);
  const listed = workspace ? unarchivedProjectIdsOf(workspace.id) : undefined;
  const unlisted = listed
    ? [...new Set((visits ?? []).map((visit) => visit.project.id))].filter((id) => !listed.includes(id))
    : [];
  useArchivedProjectsFetch(workspaceSlug, unlisted.length > 0);
  return unlisted
    .filter((id) => {
      const project = getProjectById(id);
      return project !== undefined && project.archived_at !== null && project.member_role !== null;
    })
    .toSorted();
}
