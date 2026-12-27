/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// nerve imports
import { useTranslation } from "@nerve/i18n";
// components
import { IssueProperties } from "@/components/issues/issue-detail/properties";
import type { TIssueOperations } from "@/components/issues/issue-detail/use-issue-operations";
// hooks
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
// local imports
import { IntakeDuplicateOf } from "./duplicate-of";

type Props = {
  workspaceSlug: string;
  projectId: string;
  issueId: string;
  issueOperations: TIssueOperations;
  isEditable: boolean;
};

/**
 * The properties of the selected work item of a project's intake, as held (P5a spec 2.9): its assignees, priority, due
 * date and labels, each changed through the work item's queue of writes; its state only once it is accepted, as a work
 * item in the intake is in a state no catalog lists; and the work item it duplicates, if any.
 */
export const IntakeIssueContentProperties = observer(function IntakeIssueContentProperties(props: Props) {
  const { workspaceSlug, projectId, issueId, issueOperations, isEditable } = props;
  const { t } = useTranslation();
  const {
    issue: { getIssueDetailById },
  } = useIssueDetail();
  const issue = getIssueDetailById(issueId);
  if (!issue) return null;

  return (
    <div className="flex w-full flex-col divide-y-2 divide-subtle-1">
      <div className="w-full overflow-y-auto">
        <h5 className="mb-2 text-body-sm-medium">{t("common.properties")}</h5>
        <IssueProperties
          look="intake"
          workspaceSlug={workspaceSlug}
          projectId={projectId}
          issueId={issueId}
          issueOperations={issueOperations}
          disabled={!isEditable}
        />
        {/* a link, not a control: never dimmed as the read-only properties are */}
        <IntakeDuplicateOf
          workspaceSlug={workspaceSlug}
          projectId={projectId}
          duplicateToId={issue.intake?.duplicate_to_id ?? null}
        />
      </div>
    </div>
  );
});
