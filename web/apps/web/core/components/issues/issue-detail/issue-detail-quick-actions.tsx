/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useRef } from "react";
import { observer } from "mobx-react";
import { useNavigate } from "react-router";
// nerve imports
import { Tooltip } from "@makeplane/propel/components/tooltip";
import { LinkOutline } from "@makeplane/propel/icons";
import { useTranslation } from "@nerve/i18n";
import { IconButton } from "@nerve/propel/icon-button";
// hooks
import { usePlatformOS } from "@/hooks/use-platform-os";
// local imports
import { WorkItemDetailQuickActions } from "../issue-layouts/quick-action-dropdowns";
import { IssueSubscriptionButton } from "./subscription-button";
import { useIssueHostActions } from "./use-issue-host-actions";
import { useIssueOperations } from "./use-issue-operations";

type Props = {
  workspaceSlug: string;
  projectId: string;
  issueId: string;
};

export const IssueDetailQuickActions = observer(function IssueDetailQuickActions(props: Props) {
  const { workspaceSlug, projectId, issueId } = props;
  const { t } = useTranslation();
  // ref
  const parentRef = useRef<HTMLDivElement>(null);
  // router
  const navigate = useNavigate();
  const projectUrl = `/${workspaceSlug}/projects/${projectId}`;
  // hooks
  const { isMobile } = usePlatformOS();
  const operations = useIssueOperations(workspaceSlug, projectId, issueId);
  const { issue, link, handleCopyLink, ...actions } = useIssueHostActions(operations, {
    workspaceSlug,
    projectId,
    issueId,
    onDeleted: () => navigate(issue?.archived_at ? `${projectUrl}/archives/issues` : `${projectUrl}/issues`),
    onRestored: () => navigate(link),
  });
  if (!issue) return <></>;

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
                onClick={handleCopyLink}
                icon={LinkOutline}
                aria-label={t("common.actions.copy_link")}
              />
            </Tooltip>
            <WorkItemDetailQuickActions
              parentRef={parentRef}
              issue={issue}
              {...actions}
              onArchiveConfirmed={() => navigate(`${projectUrl}/issues`)}
            />
          </div>
        </div>
      </div>
    </>
  );
});
