/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useRef } from "react";
import { observer } from "mobx-react";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import { LinkOutline, RightSidePaneOutline } from "@makeplane/propel/icons";
import { IconButton } from "@nerve/propel/icon-button";
import { TOAST_TYPE, setToast } from "@nerve/propel/toast";
import { Tooltip } from "@makeplane/propel/components/tooltip";
import { EIssuesStoreType } from "@nerve/types";
import { cn, generateWorkItemLink } from "@nerve/utils";
// hooks
import { useAppTheme } from "@/hooks/store/use-app-theme";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useIssues } from "@/hooks/store/use-issues";
import { useProject } from "@/hooks/store/use-project";
import { useNavigate } from "react-router";
import { usePlatformOS } from "@/hooks/use-platform-os";
import { useCopyLink } from "@/hooks/use-copy-link";
// local imports
import { useDetailScope } from "../issue-detail-widgets/use-detail-scope";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { useDetailCommand } from "./use-issue-operations";
import { IssueSubscriptionButton } from "./subscription-button";
import { WorkItemDetailQuickActions } from "../issue-layouts/quick-action-dropdowns";

type Props = {
  workspaceSlug: string;
  projectId: string;
  issueId: string;
};

export const IssueDetailQuickActions = observer(function IssueDetailQuickActions(props: Props) {
  const { workspaceSlug, projectId, issueId } = props;
  const { t } = useTranslation();
  const copyLink = useCopyLink();

  // ref
  const parentRef = useRef<HTMLDivElement>(null);

  // router
  const navigate = useNavigate();
  const run = useDetailCommand(workspaceSlug, projectId, issueId);
  const capture = useDetailScope(workspaceSlug, projectId, issueId);

  // hooks
  const { isMobile } = usePlatformOS();
  const { issueDetailSidebarCollapsed, toggleIssueDetailSidebar } = useAppTheme();
  const { getProjectIdentifierById } = useProject();
  const {
    issue: { getIssueById },
    removeIssue,
    archiveIssue,
  } = useIssueDetail();
  const {
    issues: { restoreIssue },
  } = useIssues(EIssuesStoreType.ARCHIVED);
  const {
    issues: { removeIssue: removeArchivedIssue },
  } = useIssues(EIssuesStoreType.ARCHIVED);

  // derived values
  const issue = getIssueById(issueId);
  if (!issue) return <></>;

  const projectIdentifier = getProjectIdentifierById(projectId);

  const workItemLink = generateWorkItemLink({
    workspaceSlug: workspaceSlug,
    projectId,
    issueId,
    projectIdentifier,
    sequenceId: issue?.sequence_id,
  });

  // handlers
  const handleCopyText = () => copyLink(workItemLink, t("common.copied_to_clipboard"));

  const handleDeleteIssue = async () => {
    const current = capture();
    if (!current()) throw new SessionChangedError();
    const deleteIssue = issue.archived_at ? removeArchivedIssue : removeIssue;
    const redirectionPath = issue.archived_at
      ? `/${workspaceSlug}/projects/${projectId}/archives/issues`
      : `/${workspaceSlug}/projects/${projectId}/issues`;
    await deleteIssue(workspaceSlug, projectId, issueId);
    if (!current()) throw new SessionChangedError();
    navigate(redirectionPath);
  };

  const handleArchiveIssue = () => archiveIssue(workspaceSlug, projectId, issueId);

  const handleRestore = async () => {
    await run(() => restoreIssue(workspaceSlug, projectId, issueId));
    setToast({
      type: TOAST_TYPE.SUCCESS,
      title: t("issue.restore.success.title"),
      message: t("issue.restore.success.message"),
    });
    navigate(workItemLink);
  };

  return (
    <>
      <div className="flex flex-shrink-0 items-center justify-end">
        <div className="flex flex-wrap items-center gap-2">
          <IssueSubscriptionButton workspaceSlug={workspaceSlug} projectId={projectId} issueId={issueId} />
          <div className="flex flex-wrap items-center gap-2 text-tertiary">
            <Tooltip label={t("common.actions.copy_link")} disabled={isMobile}>
              <IconButton
                variant="secondary"
                size="lg"
                onClick={handleCopyText}
                icon={LinkOutline}
                aria-label={t("common.actions.copy_link")}
              />
            </Tooltip>
            {/* the work item's sidebar: beside it on a wide window, where nothing closes it (IssueDetailRoot) */}
            <IconButton
              variant="tertiary"
              size="lg"
              icon={RightSidePaneOutline}
              aria-label={t("aria_labels.toggle_details")}
              aria-pressed={!issueDetailSidebarCollapsed}
              onClick={() => toggleIssueDetailSidebar()}
              className={cn("md:hidden", { "bg-accent-subtle text-accent-primary": !issueDetailSidebarCollapsed })}
            />
            <WorkItemDetailQuickActions
              parentRef={parentRef}
              issue={issue}
              handleDelete={handleDeleteIssue}
              handleArchive={handleArchiveIssue}
              onArchiveConfirmed={() => navigate(`/${workspaceSlug}/projects/${projectId}/issues`)}
              handleRestore={handleRestore}
            />
          </div>
        </div>
      </div>
    </>
  );
});
