/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { WorkspaceRole } from "@nerve/api-client";
import { EUserWorkspaceRoles } from "@nerve/types";

/**
 * Whether the caller reads and writes his favorites in a workspace (M7 design 3.8; M7/P7 spec 2.2, R2): his role there
 * is an admin's or a member's, as nerve's favorite.read and favorite.write decide; a guest's is refused (forbidden), and
 * one with no role there (not its member, or its workspaces not yet fetched) has none. The role is the permission
 * store's by the route's workspace (getWorkspaceRoleByWorkspaceSlug), never the router store's. The sidebar reads his
 * favorites by it (useFavoritesRead). A store-free module of lib, as views-entry.ts is.
 */
export function favoritesOn(role: WorkspaceRole | undefined): boolean {
  return role === EUserWorkspaceRoles.ADMIN || role === EUserWorkspaceRoles.MEMBER;
}
