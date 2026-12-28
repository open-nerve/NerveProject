/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import React from "react";
import { observer } from "mobx-react";
import { useParams } from "react-router";
import { useSessionSWR } from "@/lib/use-session-swr";
import { useUserPermissions } from "@/hooks/store/user";
import { useTranslation } from "@nerve/i18n";
import { errorMessageKey } from "@/lib/error-messages";
// nerve imports
import { ISSUE_STORE_TO_FILTERS_MAP } from "@nerve/constants";
import { EIssuesStoreType, type TProfileViews } from "@nerve/types";
// components
import { IssueListLayout } from "@/components/issues/issue-layouts/issue-list-layout";
import { IssueListFrame } from "@/components/issues/issue-layouts/list-frame";
import { IssuePeekOverview } from "@/components/issues/peek-overview";
import { WorkspaceLevelWorkItemFiltersHOC } from "@/components/work-item-filters/filters-hoc/workspace-level";
import { FiltersRow } from "@/components/rich-filters/filters-row";
// hooks
import { mayReadList } from "@/hooks/list-pages";
import { useIssues } from "@/hooks/store/use-issues";
import { IssuesStoreContext } from "@/hooks/use-issue-layout-store";
import { useListPreferences } from "@/hooks/use-list-preferences";
import { useWorkspaceLabelCatalog } from "@/hooks/use-workspace-label-catalog";

type Props = {
  type: TProfileViews;
};

export const ProfileIssuesPage = observer(function ProfileIssuesPage(props: Props) {
  const { type } = props;
  const { workspaceSlug, userId } = useParams();
  // store hooks
  const {
    issuesFilter: { getIssueFilters, fetchFilters },
  } = useIssues(EIssuesStoreType.PROFILE);
  const issueFilters = workspaceSlug && userId ? getIssueFilters(userId, workspaceSlug) : undefined;
  const { updateFilterExpression } = useListPreferences(EIssuesStoreType.PROFILE);
  // derived values

  const allowed = mayReadList(EIssuesStoreType.PROFILE, useUserPermissions(), { workspaceSlug, userId });
  const { t } = useTranslation();
  const { error } = useSessionSWR(allowed ? ["PROFILE_ISSUE_FILTERS", workspaceSlug, userId] : null, (slug, user) =>
    fetchFilters(slug, user)
  );
  // the label groups' names and the label filter's options come from the workspace's catalog (M7/P6b spec 2.12)
  useWorkspaceLabelCatalog(workspaceSlug ?? "", allowed);
  if (error) return <div role="alert">{t(errorMessageKey(error))}</div>;
  if (!allowed) return null;

  if (!workspaceSlug || !userId) return null;

  return (
    <IssuesStoreContext.Provider value={EIssuesStoreType.PROFILE}>
      <WorkspaceLevelWorkItemFiltersHOC
        entityId={userId}
        entityType={EIssuesStoreType.PROFILE}
        filtersToShowByLayout={ISSUE_STORE_TO_FILTERS_MAP[EIssuesStoreType.PROFILE].filters}
        initialWorkItemFilters={issueFilters}
        updateFilters={updateFilterExpression}
        workspaceSlug={workspaceSlug}
      >
        {({ filter: profileWorkItemsFilter }) => (
          <>
            <div className="flex h-full w-full flex-col">
              {profileWorkItemsFilter && <FiltersRow filter={profileWorkItemsFilter} />}
              <IssueListFrame>
                <IssueListLayout held={issueFilters?.displayFilters?.layout} viewId={type} />
              </IssueListFrame>
            </div>
            {/* peek overview */}
            <IssuePeekOverview hostScope={JSON.stringify(["profile", workspaceSlug, userId, type])} />
          </>
        )}
      </WorkspaceLevelWorkItemFiltersHOC>
    </IssuesStoreContext.Provider>
  );
});
