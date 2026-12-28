/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
// nerve imports
import type { Favorite } from "@nerve/api-client";
import { DropIndicator } from "@nerve/ui";
import { cn } from "@nerve/utils";
// hooks
import { useFavoriteItemDetails } from "@/components/workspace/sidebar/favorites/use-favorite-item-details";
// lib
import type { TargetFavorite } from "@/lib/favorites/favorite-tree";
// local imports
import type { FavoriteMoves } from "../favorites.helpers";
import { useFavoriteDragAndDrop } from "../favorites.helpers";
import { FavoriteItemDragHandle, FavoriteItemQuickAction, FavoriteItemTitle, FavoriteItemWrapper } from "./common";

type Props = {
  /** The route's workspace's slug, under which the row's link is. */
  workspaceSlug: string;
  favorite: TargetFavorite;
  /** Removes a favorite of the sidebar's. */
  onRemove: (favorite: Favorite) => void;
  /** Drags the sidebar's favorites and moves those dropped. */
  moves: FavoriteMoves;
};

/**
 * A favorite of a target in the sidebar (M7/P7 spec 2.3, 2.4, R7): a link to the target's page, named and drawn as
 * nerve last answered it (useFavoriteItemDetails); its menu, named by the row, removes it. The pointer drags it by its
 * grip and drops favorites on its top or bottom half, a line showing where (useFavoriteDragAndDrop).
 */
export const FavoriteRoot = observer(function FavoriteRoot({ workspaceSlug, favorite, onRemove, moves }: Props) {
  const { itemLink, itemIcon, itemTitle } = useFavoriteItemDetails(workspaceSlug, favorite);
  const { rowRef, gripRef, isDragging, instruction } = useFavoriteDragAndDrop(favorite, moves);
  // states
  const [isMenuActive, setIsMenuActive] = useState(false);

  return (
    <div ref={rowRef} className={cn("relative", { "opacity-60": isDragging })}>
      <DropIndicator classNames="pointer-events-none absolute top-0" isVisible={instruction === "reorder-above"} />
      <FavoriteItemWrapper isMenuActive={isMenuActive}>
        <FavoriteItemDragHandle ref={gripRef} isDragging={isDragging} />
        <FavoriteItemTitle href={itemLink} icon={itemIcon} title={itemTitle} />
        <FavoriteItemQuickAction
          name={itemTitle}
          isMenuActive={isMenuActive}
          onChange={setIsMenuActive}
          onRemove={() => onRemove(favorite)}
        />
      </FavoriteItemWrapper>
      <DropIndicator classNames="pointer-events-none absolute bottom-0" isVisible={instruction === "reorder-below"} />
    </div>
  );
});
