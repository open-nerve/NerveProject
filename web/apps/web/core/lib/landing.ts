/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { matchRoutes, type RouteObject } from "react-router";
import type { Workspace } from "@nerve/api-client";

/**
 * Where an onboarded account goes when no page is asked for (M3 design 3.14, 7.4): the workspace it opened last, while
 * that is still one of its workspaces; else the one created first, and of those created at the same moment, the
 * first in the list's order (nerve's: by name, then id); with none, the page that creates one. The last workspace is
 * only a hint the web app wrote (Profile.last_workspace_id): it counts only when the list has it.
 */
export function landingPath(workspaces: readonly Workspace[], lastWorkspaceId: string | null): string {
  const landing =
    workspaces.find((workspace) => workspace.id === lastWorkspaceId) ??
    workspaces.reduce<Workspace | undefined>(
      (first, workspace) =>
        first === undefined || Date.parse(workspace.created_at) < Date.parse(first.created_at) ? workspace : first,
      undefined
    );
  return landing ? `/${landing.slug}` : "/create-workspace";
}

/**
 * Which workspace's page a path is, by the app's routes (M8 P5 spec §2.13): the workspaceSlug of the route the router
 * draws for it, its last match's (a path the app has no page for falls on the catch-all, no workspace's), else none.
 * The routes tell a page of no workspace from one (settings/profile/:profileTabId is not :workspaceSlug/profile/:userId)
 * with no list of the app's own: the slugs nerve reserves for them have no copy here.
 */
export const workspaceSlugIn =
  (routes: RouteObject[]) =>
  (path: string): string | undefined =>
    matchRoutes(routes, path)?.at(-1)?.params.workspaceSlug;

/**
 * The next_path a signed-in account follows from the sign-in, sign-up or onboarding page (M2 design 3.18; M8 P5 spec
 * §2.13, the owner's (c) of 2026-12-10): a page of no workspace (workspaceSlugOf says none) always; a workspace's page
 * only while the workspace is one of the account's workspaces, its slug looked up as the workspace's shell looks it up
 * (getWorkspaceBySlug: as written). A sign-out keeps the page it left as next_path, and whoever signs in next may not be
 * a member of its workspace: such a next_path gives none, and the account lands as without one.
 */
export function followedNextPath(
  nextPath: string,
  workspaceSlugOf: (path: string) => string | undefined,
  workspaces: readonly Workspace[]
): string | undefined {
  const slug = workspaceSlugOf(nextPath);
  return slug === undefined || workspaces.some((workspace) => workspace.slug === slug) ? nextPath : undefined;
}
