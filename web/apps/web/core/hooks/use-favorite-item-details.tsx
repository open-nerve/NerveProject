/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// components
import { FavoriteItemIcon } from "@/components/workspace/sidebar/favorites/favorite-items/common";
import { favoriteLink } from "@/components/workspace/sidebar/favorites/favorite-link";
// hooks
import { useCycles } from "@/hooks/store/use-cycles";
import { useFavorites } from "@/hooks/store/use-favorites";
import { useModules } from "@/hooks/store/use-modules";
import { useProject } from "@/hooks/store/use-project";
import { useViews } from "@/hooks/store/use-views";
// store
import type { TargetFavorite } from "@/store/favorites/favorite-tree";

/**
 * What a favorite's row shows (M7/P7 spec 2.3, R7; v0 design 7.7, "the copy nerve answered last"): its target's name,
 * and a project's and a view's icon, as the target's own store holds it once nerve answered that copy after the
 * favorites' list (answeredAtOf against answeredAt, one counter of every store's answers), else the favorite's own name
 * and icon, which nerve gives as the target's when it lists the favorites: a store's older copy never hides a name the
 * list has newer. A cycle's and a module's icon is its kind's. A rename here reaches the list too, as nerve confirms it
 * (renameTarget, spec 2.7); one elsewhere shows with the next read of either. Its link is its target's page.
 */
export const useFavoriteItemDetails = (workspaceSlug: string, favorite: TargetFavorite) => {
  // store hooks
  const { answeredAt } = useFavorites();
  const projects = useProject();
  const cycles = useCycles();
  const modules = useModules();
  const views = useViews();
  // derived values
  const id = favorite.entity_id;
  const listedAt = answeredAt(favorite.workspace_id);
  /** The target as its store holds it, if nerve answered that copy (at heldAt) after the favorites' list. */
  const newer = <T,>(held: T | undefined, heldAt: number): T | undefined =>
    held !== undefined && heldAt > listedAt ? held : undefined;
  const itemLink = favoriteLink(workspaceSlug, favorite);

  switch (favorite.entity_type) {
    case "project": {
      const shown = newer(projects.getProjectById(id), projects.answeredAtOf(id)) ?? favorite;
      return { itemTitle: shown.name, itemIcon: <FavoriteItemIcon type="project" logo={shown.logo_props} />, itemLink };
    }
    case "view": {
      const shown = newer(views.getViewById(id), views.answeredAtOf(id)) ?? favorite;
      return { itemTitle: shown.name, itemIcon: <FavoriteItemIcon type="view" logo={shown.logo_props} />, itemLink };
    }
    case "cycle": {
      const shown = newer(cycles.getCycleById(id), cycles.answeredAtOf(id)) ?? favorite;
      return { itemTitle: shown.name, itemIcon: <FavoriteItemIcon type="cycle" />, itemLink };
    }
    case "module": {
      const shown = newer(modules.getModuleById(id), modules.answeredAtOf(id)) ?? favorite;
      return { itemTitle: shown.name, itemIcon: <FavoriteItemIcon type="module" />, itemLink };
    }
  }
};
