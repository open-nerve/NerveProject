/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { observer } from "mobx-react";
// nerve imports
import { EUserPermissions } from "@nerve/constants";
import { useTranslation } from "@nerve/i18n";
import type { TNameDescriptionLoader } from "@nerve/types";
// components
import { IssueActivity } from "@/components/issues/issue-detail/issue-activity";
import { IssueBody } from "@/components/issues/issue-detail/issue-body";
import { useIssueOperations } from "@/components/issues/issue-detail/use-issue-operations";
import { DetailResourceError } from "@/components/issues/issue-detail-widgets/resource-error";
// hooks
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useProject } from "@/hooks/store/use-project";
import { useUser, useUserPermissions } from "@/hooks/store/user";
// lib
import { intakeEditableBy } from "@/lib/intake/status";
// local imports
import { IntakeIssueContentProperties } from "./issue-properties";
import { IntakeWidgets } from "./widgets";

type Props = {
  workspaceSlug: string;
  projectId: string;
  issueId: string;
  setTitleStatus: (value: TNameDescriptionLoader) => void;
  setDescriptionStatus: (value: TNameDescriptionLoader) => void;
};

/**
 * The selected work item of a project's intake, drawn inside the detail host (P5a spec 2.7): its name and description,
 * its reactions and description versions (shown to admins and members alone, IssueDescriptionVersions), its
 * properties, and its activity and comments. Each is the work item detail's own control, writing through the work
 * item's queue (useIssueOperations), which sends a work item in the intake to its intake (R3). Who changes it is the
 * intake's rule (intakeEditableBy), which its description's images (useIssueImages, the issue host) take uploads by
 * too (P5b spec 2.2), and its attachments (IntakeWidgets, with its links, which follow the contract's issue.update,
 * P5b spec 2.3). A guest who submitted it changes its name and description alone. It stays while a triage reads the
 * work item again (R34); while the work item is not held, it says that it is loading, or why the read again failed with
 * its retry.
 */
export const IntakeDetail = observer(function IntakeDetail(props: Props) {
  const { workspaceSlug, projectId, issueId, setTitleStatus, setDescriptionStatus } = props;
  const { t } = useTranslation();
  const { rootIssueStore: root, issue: detail } = useIssueDetail();
  const { data: currentUser } = useUser();
  const { getProjectById } = useProject();
  const { getProjectRoleByWorkspaceSlugAndProjectId } = useUserPermissions();
  const issueOperations = useIssueOperations(workspaceSlug, projectId, issueId);

  const issue = detail.getIssueDetailById(issueId);
  if (!issue) {
    if (!root.verification.isUnsettled(issueId)) return null;
    const error = root.verification.getError(issueId);
    return error ? (
      <DetailResourceError
        error={error}
        retry={() => root.issues.refreshAuthoritative(issueId)}
        workspaceSlug={workspaceSlug}
        projectId={projectId}
        issueId={issueId}
      />
    ) : (
      <div role="status">{t("common.loading")}</div>
    );
  }
  const project = getProjectById(projectId);
  const role = getProjectRoleByWorkspaceSlugAndProjectId(workspaceSlug, projectId);
  const editable = intakeEditableBy(issue, project, role, currentUser?.id);
  const archived = !!project?.archived_at;

  return (
    <>
      <div className="space-y-4 pb-4">
        <IssueBody
          workspaceSlug={workspaceSlug}
          projectId={projectId}
          issue={issue}
          issueOperations={issueOperations}
          editable={editable}
          reactable={!archived}
          setTitleStatus={setTitleStatus}
          setDescriptionStatus={setDescriptionStatus}
          descriptionClassName="-ml-3 border-none"
        />
      </div>
      <div className="py-4">
        <IntakeIssueContentProperties
          workspaceSlug={workspaceSlug}
          projectId={projectId}
          issueId={issueId}
          issueOperations={issueOperations}
          isEditable={editable && role !== EUserPermissions.GUEST}
        />
      </div>
      <div className="py-4">
        <IntakeWidgets workspaceSlug={workspaceSlug} projectId={projectId} issueId={issueId} editable={editable} />
      </div>
      <div className="pt-4">
        <IssueActivity
          workspaceSlug={workspaceSlug}
          projectId={projectId}
          issueId={issueId}
          disabled={archived}
          isIntakeIssue
        />
      </div>
    </>
  );
});
