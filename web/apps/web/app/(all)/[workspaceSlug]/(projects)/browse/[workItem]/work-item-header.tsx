/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import React from "react";
import { observer } from "mobx-react";
import { useTranslation } from "@nerve/i18n";
// nerve ui
import { WorkItemsOutline } from "@makeplane/propel/icons";
import { Breadcrumbs, Header } from "@nerve/ui";
// components
import { BreadcrumbLink } from "@/components/common/breadcrumb-link";
import { IssueDetailQuickActions } from "@/components/issues/issue-detail/issue-detail-quick-actions";
// hooks
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useProject } from "@/hooks/store/use-project";
import { useNavigate } from "react-router";
// components
import { CommonProjectBreadcrumbs } from "@/components/breadcrumbs/common";

type TProps = {
  workspaceSlug: string;
  issueId: string | undefined;
  /** The route's proven project survives a confirmed deletion until its navigation completes. */
  projectId: string | undefined;
};

export const WorkItemDetailsHeader = observer(function WorkItemDetailsHeader(props: TProps) {
  const { t } = useTranslation();
  // router
  const navigate = useNavigate();
  const { workspaceSlug, issueId, projectId } = props;
  // store hooks
  const { getProjectById, loader } = useProject();
  const {
    issue: { getIssueById },
  } = useIssueDetail();
  // derived values
  const issueDetails = issueId ? getIssueById(issueId) : undefined;
  const projectDetails = projectId ? getProjectById(projectId) : undefined;

  if (!projectId || !issueId) return null;
  return (
    <Header>
      <Header.LeftItem>
        <Breadcrumbs onBack={() => navigate(-1)} isLoading={loader === "init-loader"}>
          <CommonProjectBreadcrumbs workspaceSlug={workspaceSlug} projectId={projectId} />
          <Breadcrumbs.Item
            component={
              <BreadcrumbLink
                label={t("work_items")}
                href={`/${workspaceSlug}/projects/${projectId}/issues`}
                icon={<WorkItemsOutline className="h-4 w-4 text-tertiary" />}
              />
            }
          />
          <Breadcrumbs.Item
            component={
              <BreadcrumbLink
                label={projectDetails && issueDetails ? `${projectDetails.identifier}-${issueDetails.sequence_id}` : ""}
              />
            }
          />
        </Breadcrumbs>
      </Header.LeftItem>
      <Header.RightItem>
        {projectId && issueId && (
          <IssueDetailQuickActions workspaceSlug={workspaceSlug} projectId={projectId} issueId={issueId} />
        )}
      </Header.RightItem>
    </Header>
  );
});
