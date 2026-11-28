/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { observer } from "mobx-react";
// components
import { IssuePeekOverview } from "@/components/issues/peek-overview";
// hooks
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useProjectLabelsRead } from "@/hooks/use-project-labels-read";

/**
 * The home's peek (M7/P7 spec 2.10, R14): the shared peek (M4's, P5b's, unchanged), scoped to the workspace's home.
 * While it is open on a work item of the workspace's, the labels of the work item's project are read, by the key the
 * project's pages read them by (useProjectLabelsRead), as no project's pages around the home read them: the labels a
 * work item holds show by that catalog (as the notifications page's preview). A work item's row opens it only on a
 * project the caller is a member of, not archived, so the shared peek, which shows one to a member alone, shows it.
 * A peek records no visit (spec 2.8).
 */
export const HomePeek = observer(function HomePeek({ workspaceSlug }: { workspaceSlug: string }) {
  const { peekIssue } = useIssueDetail();
  useProjectLabelsRead(peekIssue?.workspaceSlug === workspaceSlug ? peekIssue.projectId : undefined);

  return <IssuePeekOverview hostScope={JSON.stringify(["home", workspaceSlug])} />;
});
