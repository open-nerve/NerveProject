/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { IssueDetail } from "@nerve/api-client";
import type { IssueChange } from "@nerve/types";
import { IssueDetailHost } from "../detail-host";
import { useIssueOperations } from "./use-issue-operations";
import { observer } from "mobx-react";
// nerve imports
import { EUserPermissions, EUserPermissionsLevel } from "@nerve/constants";
import { useTranslation } from "@nerve/i18n";
// assets
import emptyIssue from "@/app/assets/empty-state/issue.svg?url";
// components
import { EmptyState } from "@/components/common/empty-state";
// hooks
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useUserPermissions } from "@/hooks/store/user";
import useSize from "@/hooks/use-window-size";
import { useNavigate } from "react-router";
// local components
import { IssuePeekOverview } from "../peek-overview";
import { IssueMainContent } from "./main-content";
import { IssueDetailsSidebar } from "./sidebar";
import { DetailResourceError } from "../issue-detail-widgets/resource-error";

export type TIssueOperations<TUpdate = IssueChange> = {
  fetch: (workspaceSlug: string, projectId: string, issueId: string, loader?: boolean) => Promise<void>;
  /** Gives the work item as nerve stored it, whose text may be nerve's own writing of what was sent. */
  update: (workspaceSlug: string, projectId: string, issueId: string, data: TUpdate) => Promise<IssueDetail>;
  /** Capture persistence authorization while the input's host is alive, for its final unmount flush. */
  prepareUpdate?: () => TIssueOperations<TUpdate>["update"];
  restore?: (workspaceSlug: string, projectId: string, issueId: string) => Promise<void>;
};

export type TIssueDetailRoot = {
  workspaceSlug: string;
  projectId: string;
  issueId: string;
  is_archived?: boolean;
};

export const IssueDetailRoot = observer(function IssueDetailRoot(props: TIssueDetailRoot) {
  const { t } = useTranslation();
  const { workspaceSlug, projectId, issueId, is_archived = false } = props;
  // router
  const navigate = useNavigate();
  // hooks
  const {
    issue: { getIssueById },
    rootIssueStore,
    subIssues,
    relation,
    link,
  } = useIssueDetail();
  const { allowPermissions } = useUserPermissions();
  // The work item's properties are beside it, or within it on a window too narrow for that: in one place at a time.
  const isNarrow = useSize()[0] < 768;

  const issueOperations = useIssueOperations(workspaceSlug, projectId, issueId);

  // issue details
  const issue = getIssueById(issueId);
  const archived =
    is_archived ||
    !!issue?.archived_at ||
    !!rootIssueStore.rootStore.projectRoot.project.getProjectById(projectId)?.archived_at;
  const readError =
    subIssues.getError(issueId) ??
    relation.getError(issueId) ??
    link.getError(issueId) ??
    rootIssueStore.verification.getError(issueId);
  const retryRead = async () => {
    const resources = [subIssues, relation, link].filter((resource) => resource.getError(issueId));
    if (resources.length)
      await Promise.all(resources.map((resource) => resource.retry(workspaceSlug, projectId, issueId)));
    else await rootIssueStore.issues.refreshAuthoritative(issueId);
  };
  // checking if issue is editable, based on user role
  const isEditable = allowPermissions(
    [EUserPermissions.ADMIN, EUserPermissions.MEMBER],
    EUserPermissionsLevel.PROJECT,
    workspaceSlug,
    projectId
  );

  return (
    <>
      <IssueDetailHost workspaceSlug={workspaceSlug} projectId={projectId} issueId={issueId}>
        {!issue && rootIssueStore.verification.isUnsettled(issueId) ? (
          readError ? (
            <DetailResourceError
              error={readError}
              retry={retryRead}
              workspaceSlug={workspaceSlug}
              projectId={projectId}
              issueId={issueId}
            />
          ) : (
            <div role="status">{t("common.loading")}</div>
          )
        ) : !issue ? (
          <EmptyState
            image={emptyIssue}
            title={t("issue.empty_state.issue_detail.title")}
            description={t("issue.empty_state.issue_detail.description")}
            primaryButton={{
              text: t("issue.empty_state.issue_detail.primary_button.text"),
              onClick: () => navigate(`/${workspaceSlug}/projects/${projectId}/issues`),
            }}
          />
        ) : (
          <div
            // Busy as it is read again, everything in it staying in use.
            aria-busy={rootIssueStore.verification.isUnsettled(issueId)}
            className="flex h-full w-full overflow-hidden"
          >
            <div className="h-full w-full space-y-6 overflow-y-auto px-9 py-5">
              <IssueMainContent
                workspaceSlug={workspaceSlug}
                projectId={projectId}
                issueId={issueId}
                issueOperations={issueOperations}
                isEditable={isEditable}
                isArchived={archived}
                showProperties={isNarrow}
              />
            </div>
            {!isNarrow && (
              <div className="relative z-[5] h-full w-1/4 min-w-[300px] border-l border-subtle bg-surface-1 lg:min-w-80 xl:min-w-96">
                <IssueDetailsSidebar
                  workspaceSlug={workspaceSlug}
                  projectId={projectId}
                  issueId={issueId}
                  issueOperations={issueOperations}
                  isEditable={!archived && isEditable}
                />
              </div>
            )}
          </div>
        )}
      </IssueDetailHost>
      {/* peek overview */}
      <IssuePeekOverview hostScope={JSON.stringify(["detail", workspaceSlug, projectId, issueId])} />
    </>
  );
});
