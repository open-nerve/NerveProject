/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { RefObject } from "react";
import { observer } from "mobx-react";
// nerve imports
import type { EditorRefApi } from "@nerve/editor";
import type { TNameDescriptionLoader } from "@nerve/types";
// hooks
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
// local imports
import { IssueBody } from "../issue-detail/issue-body";
import { IssueIdentifier } from "../issue-detail/issue-identifier";
import { IssueParentDetail } from "../issue-detail/parent";
import type { TIssueOperations } from "../issue-detail/use-issue-operations";

type Props = {
  editorRef: RefObject<EditorRefApi | null>;
  workspaceSlug: string;
  projectId: string;
  issueId: string;
  issueOperations: TIssueOperations;
  disabled: boolean;
  isArchived: boolean;
  setTitleStatus: (value: TNameDescriptionLoader) => void;
  setDescriptionStatus: (value: TNameDescriptionLoader) => void;
};

export const PeekOverviewIssueDetails = observer(function PeekOverviewIssueDetails(props: Props) {
  const {
    editorRef,
    workspaceSlug,
    projectId,
    issueId,
    issueOperations,
    disabled,
    isArchived,
    setTitleStatus,
    setDescriptionStatus,
  } = props;
  // store hooks
  const {
    issue: { getIssueDetailById },
  } = useIssueDetail();

  // derived values
  const issue = issueId ? getIssueDetailById(issueId) : undefined;

  if (!issue || !issue.project_id) return <></>;

  return (
    <div className="space-y-2">
      {issue.parent_id && (
        <IssueParentDetail
          workspaceSlug={workspaceSlug}
          projectId={issue.project_id}
          issueId={issueId}
          issue={issue}
          issueOperations={issueOperations}
          disabled={disabled || isArchived}
        />
      )}
      <div className="flex items-center justify-between gap-2">
        <IssueIdentifier issueId={issueId} projectId={issue.project_id} size="md" enableClickToCopyIdentifier />
      </div>
      <IssueBody
        workspaceSlug={workspaceSlug}
        projectId={projectId}
        issue={issue}
        issueOperations={issueOperations}
        editable={!disabled && !isArchived}
        reactable={!isArchived}
        setTitleStatus={setTitleStatus}
        setDescriptionStatus={setDescriptionStatus}
        editorRef={editorRef}
        descriptionClassName="-ml-3 border-none"
      />
    </div>
  );
});
