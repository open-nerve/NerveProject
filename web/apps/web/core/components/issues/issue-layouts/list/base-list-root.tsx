/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { TIssueKanbanFilters } from "@nerve/types";
import { useCallback } from "react";
import { xor } from "lodash-es";
import { observer } from "mobx-react";
import { useParams } from "react-router";
// nerve constants
import { EIssueFilterType } from "@nerve/constants";
// types
import { EIssueLayoutTypes } from "@nerve/types";
// hooks
import { listPageOf } from "@/hooks/list-pages";
import { useIssues } from "@/hooks/store/use-issues";
import { usePageIssueFilters } from "@/hooks/store/use-page-issue-filters";
import { useGroupIssuesDragNDrop } from "@/components/issues/issue-layouts/use-group-dragndrop";
import { useIssueStoreType } from "@/hooks/use-issue-layout-store";
import { useIssuesActions } from "@/hooks/use-issues-actions";
import { useIssueListRefresh } from "@/hooks/use-issue-list-refresh";
import { useIssueListMount } from "@/hooks/use-issue-list-mount";
// components
import { IssueLayoutHOC } from "../issue-layout-HOC";
import { IssueListRetry } from "../issue-list-retry";
import { RowCapabilitiesProvider } from "../row-capabilities";
import { RowExpansionProvider } from "../row-expansion";
import { useListEditing } from "../use-list-editing";
import { List } from "./default";
import type { ListLayoutProps } from "./list-view-types";

export const BaseListRoot = observer(function BaseListRoot(props: ListLayoutProps) {
  const { QuickActions, viewId, readOnly = false } = props;
  // router
  const { workspaceSlug } = useParams();
  const storeType = listPageOf(useIssueStoreType());
  //stores
  const { issues } = useIssues(storeType);
  const { selectIssues, fetchNextIssues, createIssue, updateFilters } = useIssuesActions(storeType);

  const localFilters = usePageIssueFilters(storeType);
  const displayFilters = localFilters?.displayFilters;
  const orderBy = displayFilters?.order_by || undefined;

  const group_by = displayFilters?.group_by || null;
  const showEmptyGroup = displayFilters?.show_empty_groups ?? false;

  const collapsedGroups = localFilters?.kanbanFilters || ({ group_by: [], sub_group_by: [] } as TIssueKanbanFilters);

  useIssueListMount(
    storeType,
    issues.rootIssueStore,
    selectIssues,
    { limit: group_by ? 50 : 100 },
    viewId,
    String(group_by)
  );

  const groups = issues?.groups;
  const staleRefresh = useIssueListRefresh(
    issues.currentList,
    // A collapsed group is read again as it is opened; an empty one at once, as it may have no header to open it by.
    [...(groups ?? [])]
      .filter(([id, { total }]) => !total || !collapsedGroups.group_by.includes(id))
      .map(([group]) => ({ group }))
  );

  const { canCreate, canEditProperties } = useListEditing(storeType, readOnly);

  const handleOnDrop = useGroupIssuesDragNDrop(storeType, orderBy, group_by);

  const loadMoreIssues = useCallback(
    (groupId?: string) => {
      void fetchNextIssues(groupId).catch(() => {});
    },
    [fetchNextIssues]
  );

  // kanbanFilters and EIssueFilterType.KANBAN_FILTERS are used because the state is shared between kanban view and list view
  const handleCollapsedGroups = useCallback(
    (value: string) => {
      if (workspaceSlug) {
        updateFilters(EIssueFilterType.KANBAN_FILTERS, {
          group_by: xor(localFilters?.kanbanFilters?.group_by, [value]),
        } as TIssueKanbanFilters);
      }
    },
    [workspaceSlug, localFilters?.kanbanFilters, updateFilters]
  );

  return (
    <RowCapabilitiesProvider QuickActions={QuickActions} canEditProperties={canEditProperties}>
      <RowExpansionProvider viewId={viewId}>
        <IssueListRetry {...staleRefresh} />
        <IssueLayoutHOC layout={EIssueLayoutTypes.LIST}>
          <div className="relative size-full bg-surface-2">
            <List
              viewId={viewId}
              group_by={group_by}
              orderBy={orderBy}
              groups={groups ?? new Map()}
              loadMoreIssues={loadMoreIssues}
              showEmptyGroup={showEmptyGroup}
              quickAddCallback={createIssue}
              enableIssueQuickAdd={issues.viewFlags.enableQuickAdd}
              disableIssueCreation={!canCreate}
              handleOnDrop={handleOnDrop}
              handleCollapsedGroups={handleCollapsedGroups}
              collapsedGroups={collapsedGroups}
            />
          </div>
        </IssueLayoutHOC>
      </RowExpansionProvider>
    </RowCapabilitiesProvider>
  );
});
