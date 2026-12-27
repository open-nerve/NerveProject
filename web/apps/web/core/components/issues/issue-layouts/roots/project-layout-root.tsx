/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { useParams } from "react-router";
import { useSessionSWR } from "@/lib/use-session-swr";
import { useUserPermissions } from "@/hooks/store/user";
import { useTranslation } from "@nerve/i18n";
import { errorMessageKey } from "@/lib/error-messages";
// nerve constants
import { ISSUE_STORE_TO_FILTERS_MAP } from "@nerve/constants";
import { EIssuesStoreType } from "@nerve/types";
// components
import { ProjectLevelWorkItemFiltersHOC } from "@/components/work-item-filters/filters-hoc/project-level";
import { FiltersRow } from "@/components/rich-filters/filters-row";
// hooks
import { useIssues } from "@/hooks/store/use-issues";
import { usePageFilterExpression } from "@/hooks/use-page-filter-expression";
import { mayReadList } from "@/hooks/list-pages";
import { useListPreferencesFollow } from "@/hooks/use-list-preferences-follow";
import { IssuesStoreContext } from "@/hooks/use-issue-layout-store";
// local imports
import { IssuePeekOverview } from "../../peek-overview";
import { IssueListLayout } from "../issue-list-layout";
import { IssueListFrame } from "../list-frame";
import { PreferencesRereadFailure } from "../preferences-reread-failure";

export const ProjectLayoutRoot = observer(function ProjectLayoutRoot() {
  // router
  const { workspaceSlug, projectId } = useParams();
  // hooks
  const { issuesFilter } = useIssues(EIssuesStoreType.PROJECT);
  const follow = useListPreferencesFollow(EIssuesStoreType.PROJECT);
  const updateExpression = usePageFilterExpression(
    EIssuesStoreType.PROJECT,
    workspaceSlug,
    projectId,
    issuesFilter,
    follow
  );
  // derived values
  const workItemFilters = projectId ? issuesFilter?.getIssueFilters(projectId) : undefined;

  const allowed = mayReadList(EIssuesStoreType.PROJECT, useUserPermissions(), { workspaceSlug, projectId });
  const { t } = useTranslation();
  const { error, mutate } = useSessionSWR(
    allowed ? ["PROJECT_ISSUE_FILTERS", workspaceSlug, projectId] : null,
    (slug, project) => issuesFilter.fetchFilters(slug, project)
  );
  // nerve could not give the page's preferences first: M4's words (P6b spec 2.8 leaves them; M8). Once given, a read
  // of them again that fails leaves the list under the preferences read, with a line above it that says so (R4).
  if (error !== undefined && !workItemFilters) return <div role="alert">{t(errorMessageKey(error))}</div>;
  if (!allowed) return null;

  if (!workspaceSlug || !projectId || !workItemFilters) return <></>;
  return (
    <IssuesStoreContext.Provider value={EIssuesStoreType.PROJECT}>
      <ProjectLevelWorkItemFiltersHOC
        entityType={EIssuesStoreType.PROJECT}
        entityId={projectId}
        filtersToShowByLayout={ISSUE_STORE_TO_FILTERS_MAP[EIssuesStoreType.PROJECT].filters}
        initialWorkItemFilters={workItemFilters}
        updateFilters={updateExpression}
        projectId={projectId}
        workspaceSlug={workspaceSlug}
        enableSaveView
        preferences={issuesFilter}
      >
        {({ filter: projectWorkItemsFilter }) => (
          <div className="relative flex h-full w-full flex-col overflow-hidden">
            {error !== undefined && <PreferencesRereadFailure error={error} onRetry={() => void mutate()} />}
            {projectWorkItemsFilter && <FiltersRow filter={projectWorkItemsFilter} />}
            <IssueListFrame>
              <IssueListLayout held={workItemFilters.displayFilters?.layout} />
            </IssueListFrame>
            {/* peek overview */}
            <IssuePeekOverview hostScope={JSON.stringify(["project", workspaceSlug, projectId])} />
          </div>
        )}
      </ProjectLevelWorkItemFiltersHOC>
    </IssuesStoreContext.Provider>
  );
});
