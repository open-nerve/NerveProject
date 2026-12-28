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
import { useIssueListRefresh } from "@/hooks/use-issue-list-refresh";
import { useIssueListMount } from "@/hooks/use-issue-list-mount";
// local imports
import { IssueLayoutHOC } from "../issue-layout-HOC";
import { IssueListRetry } from "../issue-list-retry";
import type { ListLayoutProps } from "../list/list-view-types";
import { RowCapabilitiesProvider } from "../row-capabilities";
import { useListEditing } from "../use-list-editing";
import { SpreadsheetView } from "./spreadsheet-view";
import { RowExpansionProvider } from "../row-expansion";

export const BaseSpreadsheetRoot = observer(function BaseSpreadsheetRoot(props: ListLayoutProps) {
  const { QuickActions, readOnly = false } = props;
  // store hooks
  const storeType = listPageOf(useIssueStoreType());
  const { issues } = useIssues(storeType);
  const filters = usePageIssueFilters(storeType);
  const { selectIssues, fetchNextIssues, createIssue, updateFilters } = useIssuesActions(storeType);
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

  if (!Array.isArray(issueIds)) return null;

  return (
    <RowCapabilitiesProvider QuickActions={QuickActions} canEditProperties={canEditProperties}>
      <RowExpansionProvider>
        <IssueListRetry {...staleRefresh} />
        <IssueLayoutHOC layout={EIssueLayoutTypes.SPREADSHEET}>
          <SpreadsheetView
            displayFilters={filters?.displayFilters ?? {}}
            handleDisplayFilterUpdate={handleDisplayFiltersUpdate}
            issueIds={issueIds}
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
    </RowCapabilitiesProvider>
  );
});
