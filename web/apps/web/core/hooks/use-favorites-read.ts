/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// hooks
import { useFavorites } from "@/hooks/store/use-favorites";
import { useWorkspace } from "@/hooks/store/use-workspace";
import { useUserPermissions } from "@/hooks/store/user";
// lib
import { favoritesOn } from "@/lib/favorites-gate";
import { useSessionSWR } from "@/lib/use-session-swr";
// store
import type { WorkspaceRef } from "@/store/favorites/favorite-changes";
import type { FavoriteBranch } from "@/store/favorites/favorite-tree";

/** The caller's favorites in the route's workspace, as the sidebar reads them. */
export type FavoritesRead = {
  /** The route's workspace: its id holds the favorites, its slug names it to nerve. */
  workspace: WorkspaceRef;
  /** The tree of the list the store holds (getFavoriteTree); undefined until nerve answers a read. */
  tree: FavoriteBranch[] | undefined;
  /**
   * Why the latest read failed, while it did and no read again is out (SWR's error, which the key keeps until a read
   * succeeds): while one is, nothing held shows as while the first is out. A list held stays the store's meanwhile.
   */
  error: unknown;
  /** Reads them again. */
  retry: () => void;
};

/**
 * The sidebar's read of the caller's favorites in the route's workspace (M7/P7 spec 2.2, R2), its one definition: the
 * workspace by the route's slug, the caller's role there by the slug (getWorkspaceRoleByWorkspaceSlug); his favorites,
 * read once he is its admin or member (favoritesOn), by the one key every copy of the sidebar shares (the workspace's
 * id, which holds them, and its slug, which names it to nerve), so that SWR makes one read for both; SWR's other
 * options are its default, so that a sidebar mounted again within its deduplication reads nothing. Nothing for its
 * guest, one with no role there, or a workspace the caller's list does not hold. Gives what the sidebar shows.
 */
export function useFavoritesRead(workspaceSlug: string | undefined): FavoritesRead | undefined {
  // store hooks
  const { getWorkspaceBySlug } = useWorkspace();
  const { getWorkspaceRoleByWorkspaceSlug } = useUserPermissions();
  const { fetchFavorites, getFavoriteTree } = useFavorites();
  // derived values
  const on = workspaceSlug !== undefined && favoritesOn(getWorkspaceRoleByWorkspaceSlug(workspaceSlug));
  const workspace = on ? getWorkspaceBySlug(workspaceSlug) : null;
  const { error, isValidating, mutate } = useSessionSWR(
    workspace ? ["FAVORITES", workspace.id, workspace.slug] : null,
    (id, slug) => fetchFavorites({ id, slug })
  );
  if (!workspace) return undefined;
  return {
    workspace: { id: workspace.id, slug: workspace.slug },
    tree: getFavoriteTree(workspace.id),
    error: isValidating ? undefined : error,
    retry: () => void mutate(),
  };
}
