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
import { SquareStackIcon } from "lucide-react";
import { useTranslation } from "@nerve/i18n";
import type { TContextMenuItem } from "@nerve/ui";

/** What a command is named (an i18n key) and drawn with. */
type Look = Pick<TContextMenuItem, "icon" | "className" | "iconClassName"> & { title: string };

/** How each command of the menus of one thing is named and drawn, in every menu that has it. */
const COMMANDS = {
  edit: { title: "common.actions.edit", icon: EditOutline },
  "make-a-copy": { title: "common.actions.make_a_copy", icon: CopyOutline },
  "open-in-new-tab": { title: "common.actions.open_in_new_tab", icon: NewTabOutline },
  "copy-link": { title: "common.actions.copy_link", icon: LinkOutline },
  "move-to_top": { title: "issue.move.to_top", icon: DoubleChevronLeftOutline, iconClassName: "rotate-90" },
  "move-up": { title: "issue.move.up", icon: ChevronUpOutline },
  "move-down": { title: "issue.move.down", icon: ChevronDownOutline },
  "move-to_bottom": { title: "issue.move.to_bottom", icon: DoubleChevronRightOutline, iconClassName: "rotate-90" },
  "move-to-issues": { title: "move_to_project", icon: SquareStackIcon },
  "remove-from-view": { title: "remove", icon: CloseCircleOutline },
  archive: { title: "common.actions.archive", icon: ArchiveOutline, className: "items-start", iconClassName: "mt-1" },
  restore: { title: "common.actions.restore", icon: RestoreOutline },
  delete: { title: "common.actions.delete", icon: DeleteOutline },
} satisfies Record<string, Look>;
export type MenuCommand = keyof typeof COMMANDS;

/**
 * What a menu does for a command: disabled while there is nothing to run; what the menu names it, if its own; and what
 * it says under the name (why it is disabled).
 */
export type MenuOffer = { run: (() => void) | undefined; title?: string; description?: string };

/**
 * The entries of a menu, in the order its offers are written: what it does for each of its commands, one given nothing
 * not offered.
 */
export function useMenuItems<C extends MenuCommand>(
  offers: Record<C, (() => void) | MenuOffer | false | undefined>
): TContextMenuItem[] {
  const { t } = useTranslation();
  return (Object.keys(offers) as C[]).flatMap((key) => {
    const offer = offers[key];
    if (!offer) return [];
    const { run, title, description }: MenuOffer = typeof offer === "function" ? { run: offer } : offer;
    const look: Look = COMMANDS[key];
    return [{ ...look, key, title: t(title ?? look.title), description, action: () => run?.(), disabled: !run }];
  });
}
