/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import { ChevronRightOutline, DraftsOutline, MoreHorizontalOutline, StarFilled } from "@makeplane/propel/icons";
import { Disclosure } from "@headlessui/react";
// nerve imports
import type { Favorite } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
import { FavoriteFolderIcon } from "@nerve/propel/icons";
import { CustomMenu } from "@nerve/ui";
import { cn } from "@nerve/utils";
// store
import type { WorkspaceRef } from "@/store/favorites/favorite-changes";
import type { FavoriteBranch } from "@/store/favorites/favorite-tree";
import { isTargetFavorite } from "@/store/favorites/favorite-tree";
// local imports
import { FavoriteFolderForm } from "./favorite-folder-form";
import { FavoriteRoot } from "./favorite-items";

type Props = {
  /** The route's workspace, whose favorites the folder is of. */
  workspace: WorkspaceRef;
  /** The folder, and the favorites it holds in their order. */
  branch: FavoriteBranch;
  /** Removes a favorite of the sidebar's, the folder with what it holds. */
  onRemove: (favorite: Favorite) => void;
};

/**
 * A folder of the sidebar's favorites (M7/P7 spec 2.3, R6): one toggle, named by the folder, that opens and closes the
 * favorites it holds (Space and Enter too, a native button with no other inside); its menu, named by the folder,
 * renames it in its line (FavoriteFolderForm, in place of the toggle) and removes it with the favorites it holds,
 * without asking. A folder holds only favorites of targets (nerve keeps no folder in a folder). Folders are
 * not dragged here yet (M7/P7 T4).
 */
export const FavoriteFolder = observer(function FavoriteFolder({ workspace, branch, onRemove }: Props) {
  const { favorite, children } = branch;
  // states
  const [renaming, setRenaming] = useState(false);
  const [isMenuActive, setIsMenuActive] = useState(false);
  // translation
  const { t } = useTranslation();

  if (renaming)
    return <FavoriteFolderForm workspace={workspace} folder={favorite} onClose={() => setRenaming(false)} />;

  return (
    <Disclosure as="div" defaultOpen={false}>
      {({ open }) => (
        <>
          <div
            className={cn(
              "group/project-item relative flex w-full items-center gap-1 rounded-md px-2 py-1.5 text-primary hover:bg-layer-1-hover",
              { "bg-surface-2": isMenuActive }
            )}
          >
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
              <CustomMenu.MenuItem onClick={() => setRenaming(true)}>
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
          </div>
          <Disclosure.Panel as="div" className="mt-0.5 flex flex-col gap-0.5 pl-4">
            {children.filter(isTargetFavorite).map((child) => (
              <FavoriteRoot key={child.id} workspaceSlug={workspace.slug} favorite={child} onRemove={onRemove} />
            ))}
          </Disclosure.Panel>
        </>
      )}
    </Disclosure>
  );
});
