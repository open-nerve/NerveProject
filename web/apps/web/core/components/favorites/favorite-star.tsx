/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { observer } from "mobx-react";
import { useParams } from "react-router";
import { StarFilled, StarOutline } from "@makeplane/propel/icons";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import { cn } from "@nerve/utils";
// hooks
import { useFavoritesOffered } from "@/hooks/use-favorites-offered";
// store
import type { WorkspaceRef } from "@/store/favorites/favorite-changes";
// lib
import type { TargetKind } from "@/lib/favorites/favorite-tree";
// local imports
import { useFavoriteToggle } from "./use-favorite-toggle";

type StarProps = {
  /** The target's kind, and its id. */
  kind: TargetKind;
  entityId: string;
  /** The target's name as its row shows it, which names the star. */
  name: string;
  /** The host's own classes of the button and of its icon. */
  className?: string;
  iconClassName?: string;
};

type Props = StarProps & {
  /**
   * Whether the host offers its target's favorite: the target is not archived, and a project the caller is a member of
   * (M7/P7 spec 2.5, R9).
   */
  offered: boolean;
};

/**
 * A target's star in its row or card (M7/P7 spec 2.5, R9): offered where its host offers it, in the route's workspace
 * once the caller is offered his favorites there (useFavoritesOffered: its admin or member, his list held); none
 * otherwise, a guest's never. A button of its own, named by its row, pressed while the row is favored; pressed, it
 * favors the target or removes its favorite (useFavoriteToggle), and is out of use until nerve answers, as while the
 * sidebar removes the row's favorite: aria-disabled, never the native disabled, which takes the focus from the star a
 * keyboard pressed (to the page's body, in all three engines: H15 (page); M7/P7 spec 2.5, re-98 m11), and a press
 * meanwhile does nothing. Its press is its own: the row it sits in, a link mostly, neither follows it nor sees it.
 */
export const FavoriteStar = observer(function FavoriteStar({ offered, ...star }: Props) {
  // router
  const { workspaceSlug } = useParams();
  // the route's workspace, where the caller is offered his favorites
  const workspaceId = useFavoritesOffered(workspaceSlug);
  if (!offered || workspaceId === undefined || workspaceSlug === undefined) return null;
  return <StarButton workspace={{ id: workspaceId, slug: workspaceSlug }} {...star} />;
});

const StarButton = observer(function StarButton(props: StarProps & { workspace: WorkspaceRef }) {
  const { workspace, kind, entityId, name, className, iconClassName } = props;
  // translation
  const { t } = useTranslation();
  const { favored, pending, toggle } = useFavoriteToggle({ workspace, kind, entityId });
  const Icon = favored ? StarFilled : StarOutline;

  return (
    <button
      type="button"
      aria-pressed={favored}
      aria-label={favored ? t("favorite_star.remove", { name }) : t("favorite_star.add", { name })}
      aria-disabled={pending || undefined}
      className={cn("grid size-4 flex-shrink-0 place-items-center aria-disabled:cursor-not-allowed", className)}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (pending) return;
        toggle();
      }}
    >
      <Icon
        aria-hidden="true"
        className={cn("size-4 text-tertiary transition-all", iconClassName, { "text-yellow-500": favored })}
      />
    </button>
  );
});
