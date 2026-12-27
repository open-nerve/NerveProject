/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// hooks
import { useFavorites } from "@/hooks/store/use-favorites";
import { useWorkspace } from "@/hooks/store/use-workspace";
import { useUserPermissions } from "@/hooks/store/user";
// lib
import { favoritesOn } from "@/lib/favorites/favorites-gate";

/**
 * The route's workspace, by its id, where the caller is offered the stars, the palette's favorite command and the
 * favorites filter (M7/P7 spec 2.2, 2.5, R9): he is its admin or member (favoritesOn, his role by the route's slug,
 * getWorkspaceRoleByWorkspaceSlug), and the store holds his favorites there, an empty list too, as the sidebar read them
 * (useFavoritesRead): none of them reads the list itself, and none is offered before it is held, as a star that knows
 * not whether it is pressed could only fail. Undefined otherwise: for a guest, one with no role there, a workspace the
 * caller's list does not hold, a page of no workspace, or a list not read yet. A component that reads it is an
 * observer: the list's answer offers them.
 */
export function useFavoritesOffered(workspaceSlug: string | undefined): string | undefined {
  // store hooks
  const { getWorkspaceBySlug } = useWorkspace();
  const { getWorkspaceRoleByWorkspaceSlug } = useUserPermissions();
  const { getFavoriteTree } = useFavorites();
  if (workspaceSlug === undefined || !favoritesOn(getWorkspaceRoleByWorkspaceSlug(workspaceSlug))) return undefined;
  const workspace = getWorkspaceBySlug(workspaceSlug);
  return workspace && getFavoriteTree(workspace.id) !== undefined ? workspace.id : undefined;
}
