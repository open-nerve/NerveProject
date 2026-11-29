/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useRef, useState } from "react";
import { observer } from "mobx-react";
import { ChevronRightOutline, CreateFolderOutline } from "@makeplane/propel/icons";
import { Tooltip } from "@makeplane/propel/components/tooltip";
// nerve imports
import type { Favorite } from "@nerve/api-client";
import { IS_FAVORITE_MENU_OPEN } from "@nerve/constants";
import { useLocalStorage } from "@nerve/hooks";
import { useTranslation } from "@nerve/i18n";
import { IconButton } from "@nerve/propel/icon-button";
import { TOAST_TYPE, setToast } from "@nerve/propel/toast";
import { cn } from "@nerve/utils";
// hooks
import { useFavorites } from "@/hooks/store/use-favorites";
import type { FavoritesRead } from "@/hooks/use-favorites-read";
import { useRefusalToast } from "@/hooks/use-refusal-toast";
// lib
import { followInSession } from "@/lib/in-session";
// store
import { isTargetFavorite } from "@/store/favorites/favorite-tree";
// local imports
import { FavoriteFolder } from "./favorite-folder";
import { FavoriteFolderForm } from "./favorite-folder-form";
import { FavoriteRoot } from "./favorite-items";
import type { FavoriteMoves } from "./favorites.helpers";
import { useFavoritesHeaderDrop } from "./favorites.helpers";

type Props = {
  /** The caller's favorites in the route's workspace, as the sidebar reads them (useFavoritesRead). */
  favorites: FavoritesRead;
};

/**
 * The sidebar's favorites (M7/P7 spec 2.3, R5–R8, R28): one toggle, named Favorites, that says whether the section is
 * open, which the browser keeps for every copy of the sidebar (IS_FAVORITE_MENU_OPEN, @nerve/hooks' useLocalStorage),
 * closed at first; a new folder, offered where the pointer or the focus is in the section once a list is held, which
 * opens the section with the folder's line first, and takes the focus back as the line closes by Escape or by nerve's
 * answer (FavoriteFolderForm's onClose). Open, it lists the tree of the list nerve answered last, in its
 * order, each favorite of a target a row, each folder a toggle of what it holds; while no list is held, why the read
 * failed, with a retry. A row's or a folder's removal goes through the store's queue (removeFavorite), said on nerve's
 * answer while the tab is in the session it was sent in, and its refusal too (useRefusalToast). The pointer drags the
 * rows and folders (spec 2.4): a drop moves the favorite through the same queue (move), one PATCH of what changes
 * reckoned in its turn, its refusal said likewise; a favorite dropped on the header leaves its folder (a ring round the
 * header while one is over it); a favorite whose change is queued or out is not dragged.
 */
export const SidebarFavoritesMenu = observer(function SidebarFavoritesMenu({ favorites }: Props) {
  const { workspace, tree, retry } = favorites;
  // states
  const [creating, setCreating] = useState(false);
  // refs
  const newFolder = useRef<HTMLButtonElement>(null);
  // store hooks
  const { removeFavorite, move, isPending } = useFavorites();
  // translation
  const { t } = useTranslation();
  const refusalToast = useRefusalToast();
  // the section's open state, kept in the browser
  const { setValue: setOpen, storedValue } = useLocalStorage<boolean>(IS_FAVORITE_MENU_OPEN, false);
  const open = storedValue === true;

  const remove = (favorite: Favorite) =>
    void followInSession(() => removeFavorite(workspace, favorite.id), {
      done: () =>
        setToast({ type: TOAST_TYPE.SUCCESS, title: t("success"), message: t("favorite_removed_successfully") }),
      failed: refusalToast,
    });

  const moves: FavoriteMoves = {
    movable: (favoriteId) => !isPending(workspace.id, favoriteId),
    move: (favoriteId, drop) => void followInSession(() => move(workspace, favoriteId, drop), { failed: refusalToast }),
  };
  const { headerRef, isOver } = useFavoritesHeaderDrop(moves);

  return (
    <div className="group/favorites flex flex-col">
      <div
        ref={headerRef}
        className={cn(
          "flex w-full items-center justify-between rounded-sm px-2 py-1.5 text-placeholder hover:bg-layer-transparent-hover",
          { "ring-2 ring-accent-strong": isOver }
        )}
      >
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="flex w-full items-center gap-1 text-left text-13 font-semibold whitespace-nowrap text-placeholder"
        >
          <span>{t("favorites")}</span>
          <ChevronRightOutline
            aria-hidden="true"
            className={cn("size-3 flex-shrink-0 transition-transform", { "rotate-90": open })}
          />
        </button>
        {tree && (
          <Tooltip label={t("create_folder")}>
            <IconButton
              ref={newFolder}
              variant="ghost"
              size="sm"
              icon={CreateFolderOutline}
              aria-label={t("aria_labels.projects_sidebar.create_favorites_folder")}
              className="pointer-events-none opacity-0 group-focus-within/favorites:pointer-events-auto group-focus-within/favorites:opacity-100 group-hover/favorites:pointer-events-auto group-hover/favorites:opacity-100"
              onClick={() => {
                setCreating(true);
                if (!open) setOpen(true);
              }}
            />
          </Tooltip>
        )}
      </div>
      {open && (
        <div className="mt-0.5 flex flex-col gap-0.5">
          {creating && tree && (
            <FavoriteFolderForm
              workspace={workspace}
              onClose={(back) => {
                setCreating(false);
                if (back) newFolder.current?.focus();
              }}
            />
          )}
          {tree ? (
            tree.map((branch) =>
              isTargetFavorite(branch.favorite) ? (
                <FavoriteRoot
                  key={branch.favorite.id}
                  workspaceSlug={workspace.slug}
                  favorite={branch.favorite}
                  onRemove={remove}
                  moves={moves}
                />
              ) : (
                <FavoriteFolder
                  key={branch.favorite.id}
                  workspace={workspace}
                  branch={branch}
                  onRemove={remove}
                  moves={moves}
                />
              )
            )
          ) : (
            <div className="flex items-center justify-between gap-2 px-2 py-1.5 text-11 text-placeholder">
              <span>{t("favorite_list.load_failed")}</span>
              <button type="button" className="text-11 font-medium text-accent-primary hover:underline" onClick={retry}>
                {t("common.retry")}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
});
