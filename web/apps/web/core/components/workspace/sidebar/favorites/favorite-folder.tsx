/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useRef, useState } from "react";
import { observer } from "mobx-react";
import { ChevronRightOutline, DraftsOutline, MoreHorizontalOutline, StarFilled } from "@makeplane/propel/icons";
import { Disclosure } from "@headlessui/react";
// nerve imports
import type { Favorite } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
import { FavoriteFolderIcon } from "@nerve/propel/icons";
import { CustomMenu, DropIndicator } from "@nerve/ui";
import { cn } from "@nerve/utils";
// store
import type { WorkspaceRef } from "@/store/favorites/favorite-changes";
// lib
import type { FavoriteBranch } from "@/lib/favorites/favorite-tree";
import { isTargetFavorite } from "@/lib/favorites/favorite-tree";
// local imports
import { FavoriteFolderForm } from "./favorite-folder-form";
import { FavoriteItemDragHandle, FavoriteRoot } from "./favorite-items";
import type { FavoriteMoves } from "./favorites.helpers";
import { useFavoriteDragAndDrop } from "./favorites.helpers";

type Props = {
  /** The route's workspace, whose favorites the folder is of. */
  workspace: WorkspaceRef;
  /** The folder, and the favorites it holds in their order. */
  branch: FavoriteBranch;
  /** Removes a favorite of the sidebar's, the folder with what it holds. */
  onRemove: (favorite: Favorite) => void;
  /** Drags the sidebar's favorites and moves those dropped. */
  moves: FavoriteMoves;
};

/**
 * A folder of the sidebar's favorites (M7/P7 spec 2.3, R6): one toggle, named by the folder, that opens and closes the
 * favorites it holds (Space and Enter too, a native button with no other inside); its menu, named by the folder,
 * renames it in its line (FavoriteFolderForm, in place of the toggle), which gives the focus back to the menu as it
 * closes by Escape or by nerve's answer, and removes it with the favorites it holds, without asking. A folder holds
 * only favorites of targets (nerve keeps no folder in a folder). The pointer drags its line by its grip, with what it
 * holds, and drops favorites on its line: by its top or bottom quarter above or below it, a line showing where; by its
 * middle into it, a ring round the line (spec 2.4, useFavoriteDragAndDrop).
 */
export const FavoriteFolder = observer(function FavoriteFolder({ workspace, branch, onRemove, moves }: Props) {
  const { favorite, children } = branch;
  const { rowRef, gripRef, isDragging, instruction } = useFavoriteDragAndDrop(favorite, moves);
  // states
  const [renaming, setRenaming] = useState(false);
  const [isMenuActive, setIsMenuActive] = useState(false);
  // refs: the menu, and whether its button takes the focus back once the line closes (FavoriteFolderForm's onClose)
  const menu = useRef<HTMLSpanElement>(null);
  const menuBack = useRef(false);
  // translation
  const { t } = useTranslation();

  // the line closed: the menu's button, mounted anew with the row, has the focus back; none once the folder is gone
  useEffect(() => {
    if (renaming || !menuBack.current) return;
    menuBack.current = false;
    menu.current?.querySelector("button")?.focus();
  }, [renaming]);

  if (renaming)
    return (
      <FavoriteFolderForm
        workspace={workspace}
        folder={favorite}
        onClose={(back) => {
          menuBack.current = back;
          setRenaming(false);
        }}
      />
    );

  return (
    <Disclosure as="div" defaultOpen={false} className={cn({ "opacity-60": isDragging })}>
      {({ open }) => (
        <>
          <div
            ref={rowRef}
            className={cn(
              "group/project-item relative flex w-full items-center gap-1 rounded-md px-2 py-1.5 text-primary hover:bg-layer-1-hover",
              { "bg-surface-2": isMenuActive, "ring-2 ring-accent-strong": instruction === "make-child" }
            )}
          >
            <DropIndicator
              classNames="pointer-events-none absolute top-0 left-0"
              isVisible={instruction === "reorder-above"}
            />
            <FavoriteItemDragHandle ref={gripRef} isDragging={isDragging} />
            <Disclosure.Button
              as="button"
              type="button"
              className="flex w-full min-w-0 flex-grow items-center gap-1.5 text-left select-none"
            >
              <span className="grid size-5 flex-shrink-0 place-items-center" aria-hidden="true">
                <FavoriteFolderIcon />
              </span>
              <span className="truncate text-13 font-medium text-secondary">{favorite.name}</span>
              <ChevronRightOutline
                aria-hidden="true"
                className={cn("size-3 flex-shrink-0 text-placeholder transition-transform", { "rotate-90": open })}
              />
            </Disclosure.Button>
            <span ref={menu} className="contents">
              <CustomMenu
                customButton={<MoreHorizontalOutline className="size-3" aria-hidden="true" />}
                customButtonClassName="grid place-items-center rounded-sm p-0.5 text-placeholder hover:bg-layer-1"
                menuButtonOnClick={() => setIsMenuActive(true)}
                onMenuClose={() => setIsMenuActive(false)}
                className={cn(
                  "pointer-events-none flex-shrink-0 opacity-0 group-focus-within/project-item:pointer-events-auto group-focus-within/project-item:opacity-100 group-hover/project-item:pointer-events-auto group-hover/project-item:opacity-100",
                  { "pointer-events-auto opacity-100": isMenuActive }
                )}
                placement="bottom-start"
                ariaLabel={t("common.item_options", { name: favorite.name })}
              >
                <CustomMenu.MenuItem
                  onClick={() => {
                    // the line takes the row's place, the menu with it, before the menu tells it closed (onMenuClose)
                    setIsMenuActive(false);
                    setRenaming(true);
                  }}
                >
                  <span className="flex items-center justify-start gap-2">
                    <DraftsOutline className="h-3.5 w-3.5 stroke-[1.5] text-tertiary" aria-hidden="true" />
                    <span>{t("favorite_folder.rename")}</span>
                  </span>
                </CustomMenu.MenuItem>
                <CustomMenu.MenuItem onClick={() => onRemove(favorite)}>
                  <span className="flex items-center justify-start gap-2">
                    <StarFilled className="text-yellow-500 h-3.5 w-3.5 flex-shrink-0" aria-hidden="true" />
                    <span>{t("favorite_folder.remove")}</span>
                  </span>
                </CustomMenu.MenuItem>
              </CustomMenu>
            </span>
            <DropIndicator
              classNames="pointer-events-none absolute bottom-0 left-0"
              isVisible={instruction === "reorder-below"}
            />
          </div>
          <Disclosure.Panel as="div" className="mt-0.5 flex flex-col gap-0.5 pl-4">
            {children.filter(isTargetFavorite).map((child) => (
              <FavoriteRoot
                key={child.id}
                workspaceSlug={workspace.slug}
                favorite={child}
                onRemove={onRemove}
                moves={moves}
              />
            ))}
          </Disclosure.Panel>
        </>
      )}
    </Disclosure>
  );
});
