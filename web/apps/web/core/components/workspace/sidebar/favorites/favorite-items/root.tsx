/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
// nerve imports
import type { Favorite } from "@nerve/api-client";
// hooks
import { useFavoriteItemDetails } from "@/hooks/use-favorite-item-details";
// store
import type { TargetFavorite } from "@/store/favorites/favorite-tree";
// local imports
import { FavoriteItemQuickAction, FavoriteItemTitle, FavoriteItemWrapper } from "./common";

type Props = {
  /** The route's workspace's slug, under which the row's link is. */
  workspaceSlug: string;
  favorite: TargetFavorite;
  /** Removes a favorite of the sidebar's. */
  onRemove: (favorite: Favorite) => void;
};

/**
 * A favorite of a target in the sidebar (M7/P7 spec 2.3, R7): a link to the target's page, named and drawn as nerve
 * last answered it (useFavoriteItemDetails); its menu, named by the row, removes it. Rows are not dragged here yet (M7/P7
 * T4).
 */
export const FavoriteRoot = observer(function FavoriteRoot({ workspaceSlug, favorite, onRemove }: Props) {
  const { itemLink, itemIcon, itemTitle } = useFavoriteItemDetails(workspaceSlug, favorite);
  // states
  const [isMenuActive, setIsMenuActive] = useState(false);

  return (
    <FavoriteItemWrapper isMenuActive={isMenuActive}>
      <FavoriteItemTitle href={itemLink} icon={itemIcon} title={itemTitle} />
      <FavoriteItemQuickAction
        name={itemTitle}
        isMenuActive={isMenuActive}
        onChange={setIsMenuActive}
        onRemove={() => onRemove(favorite)}
      />
    </FavoriteItemWrapper>
  );
});
