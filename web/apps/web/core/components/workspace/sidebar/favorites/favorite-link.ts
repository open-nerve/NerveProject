/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { TargetFavorite } from "@/store/favorites/favorite-tree";

/** Where a project's cycles, modules and views are, under its address. */
const UNDER_PROJECT = { cycle: "cycles", module: "modules", view: "views" } as const;

/**
 * The page a favorite's row goes to (M7/P7 spec 2.3, R7): its target's. A project's, its work items; a cycle's, a
 * module's and a project's view's, under its project; a workspace's own view, of no project, under the workspace's
 * views (M7/P6b). Whether the project's cycles, modules or views are turned on does not matter: the page says so.
 */
export function favoriteLink(workspaceSlug: string, favorite: TargetFavorite): string {
  const { entity_type: kind, entity_id: id, project_id: projectId } = favorite;
  if (kind === "project") return `/${workspaceSlug}/projects/${id}/issues`;
  if (projectId === null) return `/${workspaceSlug}/workspace-views/${id}`;
  return `/${workspaceSlug}/projects/${projectId}/${UNDER_PROJECT[kind]}/${id}`;
}
