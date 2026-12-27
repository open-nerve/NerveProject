/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import {
  ArchiveOutline,
  ChevronDownOutline,
  ChevronUpOutline,
  CloseCircleOutline,
  CopyOutline,
  DeleteOutline,
  DoubleChevronLeftOutline,
  DoubleChevronRightOutline,
  EditOutline,
  LinkOutline,
  NewTabOutline,
  RestoreOutline,
} from "@makeplane/propel/icons";
import type { Issue } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
import type { TContextMenuItem } from "@nerve/ui";
import { generateWorkItemLink } from "@nerve/utils";
import { useCopyLink } from "@/hooks/use-copy-link";

/** What a command of a work item's menus is named (an i18n key) and drawn with. */
type Look = Pick<TContextMenuItem, "icon" | "className" | "iconClassName"> & { title: string };

/** Every command that a menu of a work item may offer; which one does, and in which order, is the menu's own. */
const COMMANDS = {
  edit: { title: "common.actions.edit", icon: EditOutline },
  "make-a-copy": { title: "common.actions.make_a_copy", icon: CopyOutline },
  "open-in-new-tab": { title: "common.actions.open_in_new_tab", icon: NewTabOutline },
  "copy-link": { title: "common.actions.copy_link", icon: LinkOutline },
  "move-to_top": { title: "issue.move.to_top", icon: DoubleChevronLeftOutline, iconClassName: "rotate-90" },
  "move-up": { title: "issue.move.up", icon: ChevronUpOutline },
  "move-down": { title: "issue.move.down", icon: ChevronDownOutline },
  "move-to_bottom": { title: "issue.move.to_bottom", icon: DoubleChevronRightOutline, iconClassName: "rotate-90" },
  "remove-from-view": { title: "remove", icon: CloseCircleOutline },
  archive: { title: "common.actions.archive", icon: ArchiveOutline, className: "items-start", iconClassName: "mt-1" },
  restore: { title: "common.actions.restore", icon: RestoreOutline },
  delete: { title: "common.actions.delete", icon: DeleteOutline },
} satisfies Record<string, Look>;

/** What a menu does for a command: disabled while there is nothing to run; and what the menu names it, if its own. */
export type MenuOffer = { run: (() => void) | undefined; title?: string };

/** What a menu offers, in its order; a command given nothing is not offered. */
export type MenuOffers = { [C in keyof typeof COMMANDS]?: (() => void) | MenuOffer | false };

/** The entries of a work item's menu: the commands it offers, as every menu names and draws them. */
export function useMenuItems(offers: MenuOffers): TContextMenuItem[] {
  const { t } = useTranslation();
  return (Object.keys(offers) as (keyof typeof COMMANDS)[]).flatMap((key) => {
    const offer = offers[key];
    if (!offer) return [];
    const { run, title }: MenuOffer = typeof offer === "function" ? { run: offer } : offer;
    const look: Look = COMMANDS[key];
    return [{ ...look, key, title: t(title ?? look.title), action: () => run?.(), disabled: !run }];
  });
}

/** What a work item's menu does with the link of its page. */
export function useLinkCommands(
  issue: Issue,
  workspaceSlug: string | undefined,
  projectIdentifier: string | undefined
): { openInNewTab: () => void; copyLink: () => void } {
  const { t } = useTranslation();
  const copyLink = useCopyLink();
  const link = generateWorkItemLink({
    workspaceSlug,
    projectId: issue.project_id,
    issueId: issue.id,
    projectIdentifier,
    sequenceId: issue.sequence_id,
  });
  return {
    openInNewTab: () => window.open(link, "_blank", "noopener,noreferrer"),
    copyLink: () => copyLink(link, t("common.copied_to_clipboard")),
  };
}
