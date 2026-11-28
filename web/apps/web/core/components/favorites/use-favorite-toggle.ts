/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// nerve imports
import { IS_FAVORITE_MENU_OPEN } from "@nerve/constants";
import { useLocalStorage } from "@nerve/hooks";
import { useTranslation } from "@nerve/i18n";
import { TOAST_TYPE, setToast } from "@nerve/propel/toast";
// hooks
import { useFavorites } from "@/hooks/store/use-favorites";
import { useRefusalToast } from "@/hooks/use-refusal-toast";
// lib
import { followInSession } from "@/lib/in-session";
// store
import type { WorkspaceRef } from "@/store/favorites/favorite-changes";
import { targetKey } from "@/store/favorites/favorite-changes";
import type { TargetKind } from "@/store/favorites/favorite-tree";

/** A target in a workspace, whose favorite a star or a palette command offers. */
type FavoriteTarget = { workspace: WorkspaceRef; kind: TargetKind; entityId: string };

/** A target's favorite as its star and its palette command show and change it. */
type FavoriteToggle = {
  /** Whether the caller's list holds the target's favorite. */
  favored: boolean;
  /** Whether a change of it is queued or out, the sidebar's removal of its row too (isPending): they wait. */
  pending: boolean;
  /** Favors the target, or removes its favorite, as the list holds it at the press. */
  toggle: () => void;
};

/**
 * The half a target's star and its palette command share (M7/P7 spec 2.5, R9): whether the caller favors the target in
 * the workspace, whether a change of it is under way, and the change. Pressed, it favors the target or removes its
 * favorite as the list holds it then (favoriteOf), an intent of the store's queue that sends nothing when it already is
 * so in its turn; once nerve answers, while the tab is in the session it was sent in (followInSession), it says so, and
 * opens the sidebar's favorites when it added one (IS_FAVORITE_MENU_OPEN, which every copy of the sidebar follows), or
 * says why nerve refused (useRefusalToast). The list changes only on nerve's answer. With no target, which a command
 * has where none is offered, nothing is favored nor under way, and the change does nothing. A component that reads it
 * is an observer.
 */
export function useFavoriteToggle(target: FavoriteTarget | undefined): FavoriteToggle {
  // store hooks
  const { favoriteOf, isPending, add, remove } = useFavorites();
  // translation
  const { t } = useTranslation();
  const refusalToast = useRefusalToast();
  // the sidebar's favorites section, kept open in the browser
  const { setValue: setSectionOpen } = useLocalStorage<boolean>(IS_FAVORITE_MENU_OPEN, false);

  const saySuccess = (message: string) => setToast({ type: TOAST_TYPE.SUCCESS, title: t("success"), message });
  const toggle = () => {
    if (!target) return;
    const { workspace, kind, entityId } = target;
    if (favoriteOf(workspace.id, kind, entityId))
      void followInSession(() => remove(workspace, kind, entityId), {
        done: () => saySuccess(t("favorite_removed_successfully")),
        failed: refusalToast,
      });
    else
      void followInSession(() => add(workspace, kind, entityId), {
        done: () => {
          saySuccess(t("favorite_created_successfully"));
          setSectionOpen(true);
        },
        failed: refusalToast,
      });
  };

  return {
    favored: !!target && favoriteOf(target.workspace.id, target.kind, target.entityId) !== undefined,
    pending: !!target && isPending(target.workspace.id, targetKey(target.kind, target.entityId)),
    toggle,
  };
}
