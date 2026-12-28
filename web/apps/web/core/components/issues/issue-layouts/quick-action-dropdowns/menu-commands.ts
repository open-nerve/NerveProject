/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Issue } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
import { generateWorkItemLink } from "@nerve/utils";
import { useCopyLink } from "@/hooks/use-copy-link";

/**
 * The commands of each menu of a work item, whichever of them it offers now. A new one is written here first, in the
 * menus that have it: it compiles once COMMANDS (common/menu-commands.ts) draws it and each of those menus says when it
 * offers it and what it does.
 */
export type MenuCommands = {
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
