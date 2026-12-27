/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useRef } from "react";
import { useIssueImages } from "@/hooks/editor/use-issue-images";
import { observer } from "mobx-react";
// nerve imports
import type { EditorRefApi } from "@nerve/editor";
import { useIssueSaveStatus } from "@/components/issues/use-issue-save-status";
// components
import { IssueDescriptionVersions } from "@/components/issues/issue-detail/description-versions";
import { DescriptionInput, type DescriptionInputHandle } from "@/components/editor/rich-text/description-input";
import { IssueIdentifier } from "@/components/issues/issue-detail/issue-identifier";
// hooks
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useUser } from "@/hooks/store/user";
// services
// local imports
import { IssueDetailWidgets } from "../issue-detail-widgets";
import { NameDescriptionUpdateStatus } from "../issue-update-status";
import { PeekOverviewProperties } from "../peek-overview/properties";
import { IssueTitleInput } from "../title-input";
import { IssueActivity } from "./issue-activity";
import { descriptionSaves } from "./description-saves";
import { IssueParentDetail } from "./parent";
import { IssueReaction } from "./reactions";
import type { TIssueOperations } from "./use-issue-operations";
// services init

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
  // refs
  const editorRef = useRef<EditorRefApi>(null);
  const descriptionInputRef = useRef<DescriptionInputHandle>(null);
  // states
  const { status: isSubmitting, setTitleStatus, setDescriptionStatus } = useIssueSaveStatus();
  // hooks
  const { data: currentUser } = useUser();
  const {
    issue: { getIssueDetailById },
  } = useIssueDetail();
  // derived values
  const issue = issueId ? getIssueDetailById(issueId) : undefined;
  const { images } = useIssueImages(workspaceSlug, projectId, issueId);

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

        <IssueTitleInput
          workspaceSlug={workspaceSlug}
          projectId={issue.project_id}
          issueId={issue.id}
          setIsSubmitting={setTitleStatus}
          issueOperations={issueOperations}
          disabled={isArchived || !isEditable}
          value={issue.name}
        />

        <DescriptionInput
          autosaveRef={descriptionInputRef}
          images={images}
          {...descriptionSaves(issueOperations, workspaceSlug, projectId, issueId)}
          issueSequenceId={issue.sequence_id}
          containerClassName="-ml-6 border-none p-0! pl-6!"
          disabled={isArchived || !isEditable}
          editorRef={editorRef}
          entityId={issue.id}
          initialValue={issue.description_html}
          key={issue.id}
          projectId={issue.project_id}
          setIsSubmitting={setDescriptionStatus}
          workspaceSlug={workspaceSlug}
        />

        <div className="flex items-center justify-between gap-2">
          {currentUser && (
            <IssueReaction
              className="flex-shrink-0"
              workspaceSlug={workspaceSlug}
              projectId={projectId}
              issueId={issueId}
              currentUser={currentUser}
              disabled={isArchived}
            />
          )}
          <IssueDescriptionVersions
            workspaceSlug={workspaceSlug}
            projectId={issue.project_id}
            issueId={issueId}
            restoreDescription={(confirm) => descriptionInputRef.current!.restore(confirm)}
            isRestoreDisabled={!isEditable || isArchived}
          />
        </div>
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
