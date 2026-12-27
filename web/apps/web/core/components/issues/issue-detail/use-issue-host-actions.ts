/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useTranslation } from "@nerve/i18n";
import { generateWorkItemLink } from "@nerve/utils";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useProject } from "@/hooks/store/use-project";
import { useCopyLink } from "@/hooks/use-copy-link";
import { usePermissionScope } from "@/hooks/use-permission-scope";
import { SessionChangedError } from "@/lib/auth/token-manager";
import type { TIssueOperations } from "./use-issue-operations";

type Host = {
  workspaceSlug: string;
  projectId: string;
  issueId: string;
  /** Where a page goes once the work item it shows is deleted; a peek needs none, as it goes with its work item. */
  onDeleted?: () => void;
  /** Where the host goes once it is restored. */
  onRestored: () => void;
};

/**
 * What the header of a work item's detail does to it, on its page and in the peek alike: gives its link and copies it,
 * deletes it, archives it, restores it. A refusal is thrown on to the dialog or the menu that asked. A page goes on once
 * it is deleted only while it still shows the work item to the same user.
 */
export function useIssueHostActions({ restore }: Pick<TIssueOperations, "restore">, host: Host) {
  const { workspaceSlug, projectId, issueId, onDeleted, onRestored } = host;
  const { t } = useTranslation();
  const copyLink = useCopyLink();
  const capture = usePermissionScope(workspaceSlug, projectId, issueId);
  // store hooks
  const { getProjectIdentifierById } = useProject();
  const {
    issue: { getIssueById },
    removeIssue,
    archiveIssue,
  } = useIssueDetail();
  // derived values
  const issue = getIssueById(issueId);
  const link = generateWorkItemLink({
    workspaceSlug,
    projectId,
    issueId,
    projectIdentifier: getProjectIdentifierById(projectId),
    sequenceId: issue?.sequence_id,
  });

  return {
    issue,
    link,
    handleCopyLink: () => copyLink(link, t("common.copied_to_clipboard")),
    handleDelete: async () => {
      const current = capture();
      if (!current()) throw new SessionChangedError();
      await removeIssue(workspaceSlug, projectId, issueId);
      if (current()) onDeleted?.();
    },
    handleArchive: () => archiveIssue(workspaceSlug, projectId, issueId),
    handleRestore: async () => {
      await restore(workspaceSlug, projectId, issueId);
      onRestored();
    },
  };
}
