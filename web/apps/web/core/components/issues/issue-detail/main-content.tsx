/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// components
import { useIssueSaveStatus } from "@/components/issues/use-issue-save-status";
// hooks
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
// local imports
import { IssueDetailWidgets } from "../issue-detail-widgets";
import { NameDescriptionUpdateStatus } from "../issue-update-status";
import { PeekOverviewProperties } from "../peek-overview/properties";
import { IssueActivity } from "./issue-activity";
import { IssueBody } from "./issue-body";
import { IssueIdentifier } from "./issue-identifier";
import { IssueParentDetail } from "./parent";
import type { TIssueOperations } from "./use-issue-operations";

type Props = {
  workspaceSlug: string;
  projectId: string;
  issueId: string;
  issueOperations: TIssueOperations;
  isEditable: boolean;
  isArchived: boolean;
  /** Whether the work item's properties are here, before its activity: no sidebar beside it has them. */
  showProperties: boolean;
};

export const IssueMainContent = observer(function IssueMainContent(props: Props) {
  const { workspaceSlug, projectId, issueId, issueOperations, isEditable, isArchived, showProperties } = props;
  // states
  const { status: isSubmitting, setTitleStatus, setDescriptionStatus } = useIssueSaveStatus();
  // hooks
  const {
    issue: { getIssueDetailById },
  } = useIssueDetail();
  // derived values
  const issue = issueId ? getIssueDetailById(issueId) : undefined;

  if (!issue || !issue.project_id) return <></>;

  return (
    <>
      <div className="space-y-4 rounded-lg">
        {issue.parent_id && (
          <IssueParentDetail
            workspaceSlug={workspaceSlug}
            projectId={projectId}
            issueId={issueId}
            issue={issue}
            issueOperations={issueOperations}
            disabled={isArchived || !isEditable}
          />
        )}

        <div className="mb-2.5 flex items-center justify-between gap-4">
          <IssueIdentifier issueId={issueId} projectId={issue.project_id} size="md" enableClickToCopyIdentifier />
          <div className="flex items-center gap-3">
            <NameDescriptionUpdateStatus isSubmitting={isSubmitting} />
          </div>
        </div>

        <IssueBody
          workspaceSlug={workspaceSlug}
          projectId={projectId}
          issue={issue}
          issueOperations={issueOperations}
          editable={isEditable && !isArchived}
          reactable={!isArchived}
          setTitleStatus={setTitleStatus}
          setDescriptionStatus={setDescriptionStatus}
          descriptionClassName="-ml-6 border-none p-0! pl-6!"
          reactionsClassName="flex-shrink-0"
        />
      </div>

      <IssueDetailWidgets
        workspaceSlug={workspaceSlug}
        projectId={projectId}
        issueId={issueId}
        disabled={!isEditable || isArchived}
      />

      {showProperties && (
        <PeekOverviewProperties
          workspaceSlug={workspaceSlug}
          projectId={projectId}
          issueId={issueId}
          issueOperations={issueOperations}
          disabled={!isEditable || isArchived}
        />
      )}

      <IssueActivity workspaceSlug={workspaceSlug} projectId={projectId} issueId={issueId} disabled={isArchived} />
    </>
  );
});
