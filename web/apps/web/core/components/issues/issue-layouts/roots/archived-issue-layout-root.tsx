/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { useParams } from "react-router";
import { useSessionSWR } from "@/lib/use-session-swr";
import { useUserPermissions } from "@/hooks/store/user";
// nerve imports
import { ISSUE_STORE_TO_FILTERS_MAP } from "@nerve/constants";
import { EIssuesStoreType } from "@nerve/types";
// components
import { FirstRead } from "@/components/common/read-gate";
import { ProjectLevelWorkItemFiltersHOC } from "@/components/work-item-filters/filters-hoc/project-level";
// hooks
import { FiltersRow } from "@/components/rich-filters/filters-row";
import { mayReadList } from "@/hooks/list-pages";
import { useIssues } from "@/hooks/store/use-issues";
import { useListPreferences } from "@/hooks/use-list-preferences";
import { IssuesStoreContext } from "@/hooks/use-issue-layout-store";
// local imports
import { IssuePeekOverview } from "../../peek-overview";
import { IssueListLayout } from "../issue-list-layout";
import { IssueListFrame } from "../list-frame";

export const ArchivedIssueLayoutRoot = observer(function ArchivedIssueLayoutRoot() {
  // router
  const { workspaceSlug, projectId } = useParams();
  // hooks
  const { issuesFilter } = useIssues(EIssuesStoreType.ARCHIVED);
  const { updateFilterExpression } = useListPreferences(EIssuesStoreType.ARCHIVED);
  // derived values
  const workItemFilters = projectId ? issuesFilter?.getIssueFilters(projectId, workspaceSlug) : undefined;

  const allowed = mayReadList(EIssuesStoreType.ARCHIVED, useUserPermissions(), { workspaceSlug, projectId });
  const preferences = useSessionSWR(
    allowed ? ["ARCHIVED_ISSUE_FILTERS", workspaceSlug, projectId] : null,
    (slug, project) => issuesFilter.fetchFilters(slug, project)
  );
  if (!allowed || !workspaceSlug || !projectId) return null;
  if (!workItemFilters) return <FirstRead reads={[preferences]} />;
  return (
    <IssuesStoreContext.Provider value={EIssuesStoreType.ARCHIVED}>
      <ProjectLevelWorkItemFiltersHOC
        entityType={EIssuesStoreType.ARCHIVED}
        entityId={projectId}
        filtersToShowByLayout={ISSUE_STORE_TO_FILTERS_MAP[EIssuesStoreType.ARCHIVED].filters}
        initialWorkItemFilters={workItemFilters}
        updateFilters={updateFilterExpression}
        projectId={projectId}
        workspaceSlug={workspaceSlug}
      >
        {({ filter: archivedWorkItemsFilter }) => (
          <>
            {archivedWorkItemsFilter && <FiltersRow filter={archivedWorkItemsFilter} />}
            <IssueListFrame reads={[preferences]}>
              <IssueListLayout held={workItemFilters.displayFilters?.layout} />
            </IssueListFrame>
            <IssuePeekOverview hostScope={JSON.stringify(["archives", workspaceSlug, projectId])} />
          </>
        )}
      </ProjectLevelWorkItemFiltersHOC>
    </IssuesStoreContext.Provider>
  );
});
