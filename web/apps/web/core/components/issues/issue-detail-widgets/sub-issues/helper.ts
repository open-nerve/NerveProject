/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useMemo } from "react";
import type { TSubIssueOperations } from "@nerve/types";
import { useTranslation } from "@nerve/i18n";
import { useCopyLink } from "@/hooks/use-copy-link";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useRefusalToast } from "@/hooks/use-refusal-toast";
import { followInSession } from "@/lib/in-session";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { useDetailScope } from "../use-detail-scope";

export function useSubIssueOperations(workspaceSlug: string, projectId: string, hostId: string): TSubIssueOperations {
  const { t } = useTranslation();
  const copyLink = useCopyLink();
  const detail = useIssueDetail();
  const capture = useDetailScope(workspaceSlug, projectId, hostId);
  const refusal = useRefusalToast();
  const owner = useMemo(
    () => ({ detail, workspaceSlug, projectId, hostId, removing: new Set<string>() }),
    [detail, workspaceSlug, projectId, hostId]
  );
  return useMemo(() => {
    const run = async (operation: () => Promise<void>) => {
      const current = capture();
      if (!current()) return;
      await followInSession(operation, {
        failed: (error) => {
          if (current() && !(error instanceof SessionChangedError)) refusal(error);
        },
      });
    };
    return {
      copyLink: (path) => copyLink(path, t("common.copied_to_clipboard")),
      // These callers own the dialog/read error; preserve rejection so failure cannot close the form.
      fetchSubIssues: async (ws, project, parent) => {
        await detail.fetchSubIssues(ws, project, parent);
      },
      addSubIssue: (ws, project, parent, ids) => detail.createSubIssues(ws, project, parent, ids),
      // The work item's write queue sends every change in its turn; only a removal repeated meanwhile adds nothing.
      updateSubIssue: (ws, project, parent, id, body) =>
        run(() => detail.updateSubIssue(ws, project, parent, id, body)),
      removeSubIssue: async (ws, project, parent, id) => {
        const key = JSON.stringify([parent, id]);
        if (owner.removing.has(key)) return;
        owner.removing.add(key);
        try {
          await run(() => detail.removeSubIssue(ws, project, parent, id));
        } finally {
          owner.removing.delete(key);
        }
      },
      deleteSubIssue: (ws, project, parent, id) => detail.deleteSubIssue(ws, project, parent, id),
    };
  }, [capture, detail, refusal, owner, copyLink, t]);
}
