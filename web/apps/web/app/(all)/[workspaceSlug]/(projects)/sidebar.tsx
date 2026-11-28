/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { useParams } from "react-router";
// components
import { SidebarWrapper } from "@/components/sidebar/sidebar-wrapper";
import { SidebarFavoritesMenu } from "@/components/workspace/sidebar/favorites/favorites-menu";
import { SidebarProjectsList } from "@/components/workspace/sidebar/projects-list";
import { SidebarQuickActions } from "@/components/workspace/sidebar/quick-actions";
import { SidebarMenuItems } from "@/components/workspace/sidebar/sidebar-menu-items";
// hooks
import { useFavoritesRead } from "@/hooks/use-favorites-read";

export const AppSidebar = observer(function AppSidebar() {
  // router
  const { workspaceSlug } = useParams();
  // the caller's favorites in the route's workspace, its admins' and members' (M7/P7 spec 2.2)
  const favorites = useFavoritesRead(workspaceSlug);
  // the section, once a list with a favorite in it is held, or a read failed with none held (spec 2.3, R28)
  const favoritesShown =
    favorites !== undefined && (favorites.tree ? favorites.tree.length > 0 : favorites.error !== undefined);

  return (
    <SidebarWrapper quickActions={<SidebarQuickActions />}>
      <SidebarMenuItems />
      {favoritesShown && <SidebarFavoritesMenu favorites={favorites} />}
      {/* Projects List */}
      <SidebarProjectsList />
    </SidebarWrapper>
  );
});
