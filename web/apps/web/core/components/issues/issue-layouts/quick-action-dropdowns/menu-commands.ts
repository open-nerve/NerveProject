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

/**
 * The commands of each menu of a work item, whichever of them it offers now. A new one is written here first, in the
 * menus that have it: it compiles once COMMANDS draws it and each of those menus says when it offers it and what it does.
 */
type MenuCommands = {
  /** A row's, or a card's, of a page of live work items. */
  row:
    | "edit"
    | "make-a-copy"
    | "open-in-new-tab"
    | "copy-link"
    | "move-to_top"
    | "move-up"
    | "move-down"
    | "move-to_bottom"
    | "remove-from-view"
    | "archive"
    | "delete";
  /** A row's of the archive. */
  archived: "restore" | "open-in-new-tab" | "copy-link" | "delete";
  /** The work item's own page's, and its preview's. */
  detail: "make-a-copy" | "open-in-new-tab" | "archive" | "restore" | "delete";
};
type Command = MenuCommands[keyof MenuCommands];

/** How each command is named and drawn, in every menu that has it. */
const COMMANDS: Record<Command, Look> = {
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
};

/** What a menu does for a command: disabled while there is nothing to run; and what the menu names it, if its own. */
export type MenuOffer = { run: (() => void) | undefined; title?: string };

/**
 * The entries of a work item's menu, in the order its offers are written: what it does for each of its commands, one
 * given nothing not offered.
 */
export function useMenuItems<M extends keyof MenuCommands>(
  offers: Record<MenuCommands[M], (() => void) | MenuOffer | false | undefined>
): TContextMenuItem[] {
  const { t } = useTranslation();
  return (Object.keys(offers) as MenuCommands[M][]).flatMap((key) => {
    const offer = offers[key];
    if (!offer) return [];
    const { run, title }: MenuOffer = typeof offer === "function" ? { run: offer } : offer;
    const look = COMMANDS[key];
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
