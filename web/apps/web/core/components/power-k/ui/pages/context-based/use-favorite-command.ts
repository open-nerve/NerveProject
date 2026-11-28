/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useParams } from "react-router";
import { StarOff } from "lucide-react";
import { StarOutline } from "@makeplane/propel/icons";
// components
import { useFavoriteToggle } from "@/components/favorites/use-favorite-toggle";
import type { TPowerKCommandConfig } from "@/components/power-k/core/types";
// hooks
import { useCycles } from "@/hooks/store/use-cycles";
import { useModules } from "@/hooks/store/use-modules";
import { useFavoritesOffered } from "@/hooks/use-favorites-offered";

/** The page a favorite's command is on: a cycle's, or a module's. */
type PageKind = "cycle" | "module";

/** The command's title on each page, as it adds the target's favorite or removes it. */
const TITLES = {
  cycle: {
    add: "power_k.contextual_actions.cycle.add_to_favorites",
    remove: "power_k.contextual_actions.cycle.remove_from_favorites",
  },
  module: {
    add: "power_k.contextual_actions.module.add_to_favorites",
    remove: "power_k.contextual_actions.module.remove_from_favorites",
  },
} as const;

/**
 * The palette's command of the favorite of the cycle or the module of entityId, the route's, on its page (M7/P7 spec
 * 2.5, R9), which the page lists first. It is offered as the target's star is: in the route's workspace once the
 * caller is offered his favorites there (useFavoritesOffered: its admin or member, his list held), of a target its
 * store gives that nerve has not archived; none on any other page. Its title says whether it adds the favorite or
 * removes it, as the list holds it now, and shift+f runs it; it waits, offered but not enabled, while a change of the
 * favorite is under way. It favors the target or removes its favorite as the star does (useFavoriteToggle). A
 * component that reads it is an observer.
 */
export function useFavoriteCommand(kind: PageKind, entityId: string | undefined): TPowerKCommandConfig {
  // router
  const { workspaceSlug } = useParams();
  // store hooks
  const { getCycleById } = useCycles();
  const { getModuleById } = useModules();
  const workspaceId = useFavoritesOffered(workspaceSlug);
  // derived values
  const target = kind === "cycle" ? getCycleById(entityId) : getModuleById(entityId);
  const offered =
    workspaceId !== undefined && workspaceSlug !== undefined && target?.archived_at === null
      ? { workspace: { id: workspaceId, slug: workspaceSlug }, kind, entityId: target.id }
      : undefined;
  const { favored, pending, toggle } = useFavoriteToggle(offered);

  return {
    id: `toggle_${kind}_favorite`,
    i18n_title: favored ? TITLES[kind].remove : TITLES[kind].add,
    icon: favored ? StarOff : StarOutline,
    group: "contextual",
    contextType: kind,
    type: "action",
    action: toggle,
    modifierShortcut: "shift+f",
    isEnabled: () => offered !== undefined && !pending,
    isVisible: () => offered !== undefined,
    closeOnSelect: true,
  };
}
