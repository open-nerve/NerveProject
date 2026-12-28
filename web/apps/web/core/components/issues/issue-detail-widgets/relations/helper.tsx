/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useMemo } from "react";
import type { IssueChange } from "@nerve/types";
import { useTranslation } from "@nerve/i18n";
import { useCopyLink } from "@/hooks/use-copy-link";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { followInSession } from "@/lib/in-session";
import { useRefusedChange } from "@/hooks/use-late-refusal";
import { usePermissionScope } from "@/hooks/use-permission-scope";

export type TRelationIssueOperations = {
  copyLink: (path: string) => Promise<void>;
  update: (workspaceSlug: string, projectId: string, issueId: string, body: IssueChange) => Promise<void>;
  remove: (workspaceSlug: string, projectId: string, issueId: string) => Promise<void>;
};
export function useRelationOperations(workspaceSlug: string, hostId: string): TRelationIssueOperations {
  const { t } = useTranslation();
  const copyLink = useCopyLink();
  const detail = useIssueDetail();
  const project = detail.relation.getProjectId(hostId) ?? detail.issue.getIssueById(hostId)?.project_id;
  const capture = usePermissionScope(workspaceSlug, project, hostId);
  const refusedChange = useRefusedChange();
  return useMemo(
    () => ({
      copyLink: (path: string) => copyLink(path, t("common.copied_to_clipboard")),
      update: async (ws: string, projectId: string, id: string, body: IssueChange) => {
        const current = capture();
        if (!current()) return;
        await followInSession(() => detail.issue.updateIssue(ws, projectId, id, body), { failed: refusedChange(id) });
      },
      remove: (ws: string, projectId: string, id: string) => detail.issue.removeIssue(ws, projectId, id),
    }),
    [capture, detail, refusedChange, copyLink, t]
  );
}
