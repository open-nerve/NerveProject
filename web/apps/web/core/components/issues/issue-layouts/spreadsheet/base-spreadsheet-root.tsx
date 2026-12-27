/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useCallback } from "react";
import { observer } from "mobx-react";
// nerve imports
import { EIssueFilterType } from "@nerve/constants";
import type { IIssueDisplayFilterOptions } from "@nerve/types";
import { EIssueLayoutTypes } from "@nerve/types";
// hooks
import { listPageOf } from "@/hooks/list-pages";
import { useIssues } from "@/hooks/store/use-issues";
import { usePageIssueFilters } from "@/hooks/store/use-page-issue-filters";
import { useIssueStoreType } from "@/hooks/use-issue-layout-store";
import { useIssuesActions } from "@/hooks/use-issues-actions";
import { useIssueListRefresh, IssueListRetry } from "@/hooks/use-issue-list-refresh";
import { useIssueListMount } from "@/hooks/use-issue-list-mount";
// local imports
import { IssueLayoutHOC } from "../issue-layout-HOC";
import type { ListLayoutProps, TRenderQuickActions } from "../list/list-view-types";
import { useListEditing } from "../use-list-editing";
import { SpreadsheetView } from "./spreadsheet-view";
import { RowExpansionProvider } from "../row-expansion";

export const BaseSpreadsheetRoot = observer(function BaseSpreadsheetRoot(props: ListLayoutProps) {
  const { QuickActions, readOnly = false } = props;
  // store hooks
  const storeType = listPageOf(useIssueStoreType());
  const { issues } = useIssues(storeType);
  const filters = usePageIssueFilters(storeType);
  const {
    selectIssues,
    fetchNextIssues,
    createIssue,
    updateIssue,
    removeIssue,
    removeIssueFromView,
    archiveIssue,
    restoreIssue,
    updateFilters,
  } = useIssuesActions(storeType);
  const { canCreate, canEditProperties } = useListEditing(storeType, readOnly);

  useIssueListMount(storeType, issues.rootIssueStore, selectIssues, { limit: 100 });

  const staleRefresh = useIssueListRefresh(issues.currentList, [{ group: "" }]);
  const issueIds = issues.getIssueIds() ?? [];
  const nextCursor = issues.getPaginationData(undefined)?.nextCursor;

  const handleDisplayFiltersUpdate = useCallback(
    (updatedDisplayFilter: Partial<IIssueDisplayFilterOptions>) => {
      void updateFilters(EIssueFilterType.DISPLAY_FILTERS, {
        ...updatedDisplayFilter,
      }).catch(() => {});
    },
    [updateFilters]
  );

  const renderQuickActions: TRenderQuickActions = useCallback(
    ({ issue, parentRef, customActionButton, placement, portalElement }) => (
      <QuickActions
        parentRef={parentRef}
        customActionButton={customActionButton}
        issue={issue}
        handleDelete={async () => removeIssue(issue.project_id, issue.id)}
        handleRemoveFromView={removeIssueFromView && (async () => removeIssueFromView(issue.project_id, issue.id))}
        handleArchive={async () => archiveIssue && archiveIssue(issue.project_id, issue.id)}
        handleRestore={async () => restoreIssue && restoreIssue(issue.project_id, issue.id)}
        portalElement={portalElement}
        readOnly={!canEditProperties(issue.project_id ?? undefined)}
        placements={placement}
      />
    ),
    [QuickActions, canEditProperties, removeIssue, removeIssueFromView, archiveIssue, restoreIssue]
  );

  if (!Array.isArray(issueIds)) return null;

  return (
    <RowExpansionProvider>
      <IssueListRetry {...staleRefresh} />
      <IssueLayoutHOC layout={EIssueLayoutTypes.SPREADSHEET}>
        <SpreadsheetView
          displayProperties={filters?.displayProperties ?? {}}
          displayFilters={filters?.displayFilters ?? {}}
          handleDisplayFilterUpdate={handleDisplayFiltersUpdate}
          issueIds={issueIds}
          quickActions={renderQuickActions}
          updateIssue={updateIssue}
          canEditProperties={canEditProperties}
          quickAddCallback={createIssue}
          enableQuickCreateIssue={issues.viewFlags.enableQuickAdd}
          disableIssueCreation={!canCreate}
          canLoadMoreIssues={!!nextCursor}
          loadMoreIssues={() => {
            void fetchNextIssues().catch(() => {});
          }}
        />
      </IssueLayoutHOC>
    </RowExpansionProvider>
  );
});
