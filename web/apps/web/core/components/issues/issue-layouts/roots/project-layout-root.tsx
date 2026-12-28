/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { useParams } from "react-router";
import { useSessionSWR } from "@/lib/use-session-swr";
import { useUserPermissions } from "@/hooks/store/user";
// nerve constants
import { ISSUE_STORE_TO_FILTERS_MAP } from "@nerve/constants";
import { EIssuesStoreType } from "@nerve/types";
// components
import { FirstRead } from "@/components/common/read-gate";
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
  const preferences = useSessionSWR(
    allowed ? ["PROJECT_ISSUE_FILTERS", workspaceSlug, projectId] : null,
    (slug, project) => issuesFilter.fetchFilters(slug, project)
  );
  if (!allowed || !workspaceSlug || !projectId) return null;
  if (!workItemFilters) return <FirstRead reads={[preferences]} />;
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
            {projectWorkItemsFilter && <FiltersRow filter={projectWorkItemsFilter} />}
            <IssueListFrame reads={[preferences]}>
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
