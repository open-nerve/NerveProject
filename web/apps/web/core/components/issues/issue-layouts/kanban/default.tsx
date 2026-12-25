import { useParams } from "react-router";
import { getGroupByColumns, usePlanningGroupNames } from "../group-columns";
import type { IssueCreate } from "@nerve/api-client";
import { nonEmptyGroups, type Group } from "@/lib/paged-groups";
/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { Issue, IssueDetail } from "@nerve/api-client";

import type { MutableRefObject } from "react";
import { observer } from "mobx-react";
import { useTranslation } from "@nerve/i18n";
import type {
  IGroupByColumn,
  IIssueDisplayProperties,
  TIssueKanbanFilters,
  TIssueGroupByOptions,
  TIssueOrderByOptions,
  IssueChange,
} from "@nerve/types";
// constants
import { ContentWrapper } from "@nerve/ui";
// components
import RenderIfVisible from "@/components/core/render-if-visible-HOC";
import { KanbanColumnLoader } from "@/components/ui/loader/layouts/kanban-layout-loader";
// hooks
import { useKanbanView } from "@/hooks/store/use-kanban-view";
import { useIssueStoreType } from "@/hooks/use-issue-layout-store";
// parent components
import type { TRenderQuickActions } from "../list/list-view-types";
import type { GroupDropLocation } from "../group-drop";
import { isWorkspaceLevel, getApproximateCardHeight } from "../utils";
// components
import { HeaderGroupByCard } from "./headers/group-by-card";
import { KanbanGroup } from "./kanban-group";

export interface IKanBan {
  issuesMap: Readonly<Record<string, Issue | IssueDetail>>;
  groups: Map<string, Group>;
  getGroupIssueCount: (
    groupId: string | undefined,
    subGroupId: string | undefined,
    isSubGroupCumulative: boolean
  ) => number | undefined;
  displayProperties: IIssueDisplayProperties | undefined;
  sub_group_by: TIssueGroupByOptions | undefined;
  group_by: TIssueGroupByOptions | undefined;
  orderBy: TIssueOrderByOptions | undefined;
  sub_group_id?: string;
  updateIssue: ((projectId: string | null, issueId: string, data: IssueChange) => Promise<void>) | undefined;
  quickActions: TRenderQuickActions;
  collapsedGroups: TIssueKanbanFilters;
  handleCollapsedGroups: (toggle: "group_by" | "sub_group_by", value: string) => void;
  loadMoreIssues: (groupId?: string, subGroupId?: string) => void;
  enableQuickIssueCreate?: boolean;
  quickAddCallback?: (projectId: string | null | undefined, data: IssueCreate) => Promise<Issue | undefined>;
  disableIssueCreation?: boolean;
  canEditProperties: (projectId: string | undefined) => boolean;
  scrollableContainerRef?: MutableRefObject<HTMLDivElement | null>;
  handleOnDrop: (source: GroupDropLocation, destination: GroupDropLocation) => Promise<void>;
  showEmptyGroup?: boolean;
  subGroupIndex?: number;
}

export const KanBan = observer(function KanBan(props: IKanBan) {
  const {
    issuesMap,
    groups,
    getGroupIssueCount,
    displayProperties,
    sub_group_by,
    group_by,
    sub_group_id,
    updateIssue,
    quickActions,
    collapsedGroups,
    handleCollapsedGroups,
    enableQuickIssueCreate,
    quickAddCallback,
    loadMoreIssues,
    disableIssueCreation,
    canEditProperties,
    scrollableContainerRef,
    handleOnDrop,
    showEmptyGroup = true,
    orderBy,
    subGroupIndex = 0,
  } = props;
  const { t } = useTranslation();
  // store hooks
  const storeType = useIssueStoreType();
  const { workspaceSlug, projectId } = useParams();
  const issueKanBanView = useKanbanView();
  // derived values
  const isDragDisabled = !issueKanBanView?.getCanUserDragDrop(group_by, sub_group_by);

  const groupIds = nonEmptyGroups(groups);
  usePlanningGroupNames(workspaceSlug, projectId, group_by, groupIds);
  const list = getGroupByColumns({
    t,
    groupBy: group_by,
    includeNone: true,
    isWorkspaceLevel: isWorkspaceLevel(storeType),
    groupIds,
    workspaceSlug,
    projectId,
  });
  // The board in a lane of a board's lanes takes the lane's column of the sub-grouping: what its cells give a new work
  // item, and whether nerve refuses a work item's joining it (P7b spec 2.4, 2.5).
  const lane =
    sub_group_id === undefined
      ? undefined
      : getGroupByColumns({
          t,
          groupBy: sub_group_by,
          includeNone: true,
          isWorkspaceLevel: isWorkspaceLevel(storeType),
          groupIds: [sub_group_id],
          workspaceSlug,
          projectId,
        })?.find(({ id }) => id === sub_group_id);

  if (!list) return null;

  const visibilityGroupBy = (_list: IGroupByColumn): { showGroup: boolean; showIssues: boolean } => {
    if (sub_group_by) {
      const groupVisibility = {
        showGroup: true,
        showIssues: true,
      };
      if (!showEmptyGroup) {
        groupVisibility.showGroup = (getGroupIssueCount(_list.id, undefined, false) ?? 0) > 0;
      }
      return groupVisibility;
    } else {
      const groupVisibility = {
        showGroup: true,
        showIssues: true,
      };
      if (!showEmptyGroup) {
        if ((getGroupIssueCount(_list.id, undefined, false) ?? 0) > 0) groupVisibility.showGroup = true;
        else groupVisibility.showGroup = false;
      }
      if (collapsedGroups?.group_by.includes(_list.id)) groupVisibility.showIssues = false;
      return groupVisibility;
    }
  };

  const isGroupByCreatedBy = group_by === "created_by";
  const approximateCardHeight = getApproximateCardHeight(displayProperties);
  const isSubGroup = sub_group_id !== undefined;

  return (
    <ContentWrapper className="relative flex-row gap-4 !pt-2 !pb-0">
      {list &&
        list.length > 0 &&
        list.map((subList: IGroupByColumn, groupIndex) => {
          const groupByVisibilityToggle = visibilityGroupBy(subList);

          if (groupByVisibilityToggle.showGroup === false) return null;

          const issueIds = isSubGroup
            ? (groups
                .get(subList.id)
                ?.subgroups?.get(sub_group_id)
                ?.rows.map((row) => row.id) ?? [])
            : (groups.get(subList.id)?.rows.map((row) => row.id) ?? []);
          const issueLength = issueIds?.length;
          const groupHeight = issueLength * approximateCardHeight;

          return (
            <div
              key={subList.id}
              className={`group relative flex flex-shrink-0 flex-col ${
                groupByVisibilityToggle.showIssues ? `w-[350px]` : ``
              } `}
            >
              {sub_group_by === null && (
                <div className="sticky top-0 z-[2] w-full flex-shrink-0 bg-surface-2 py-1">
                  <HeaderGroupByCard
                    sub_group_by={sub_group_by}
                    group_by={group_by}
                    column_id={subList.id}
                    icon={subList.icon}
                    title={subList.name}
                    archived={subList.archived}
                    refusal={subList.refusal}
                    count={getGroupIssueCount(subList.id, undefined, false) ?? 0}
                    issuePayload={subList.payload}
                    disableIssueCreation={disableIssueCreation || isGroupByCreatedBy}
                    collapsedGroups={collapsedGroups}
                    handleCollapsedGroups={handleCollapsedGroups}
                  />
                </div>
              )}

              {groupByVisibilityToggle.showIssues && (
                <RenderIfVisible
                  verticalOffset={100}
                  horizontalOffset={100}
                  root={scrollableContainerRef}
                  classNames="h-full min-h-[120px]"
                  defaultHeight={`${groupHeight}px`}
                  placeholderChildren={
                    <KanbanColumnLoader
                      ignoreHeader
                      cardHeight={approximateCardHeight}
                      cardsInColumn={issueLength !== undefined && issueLength < 3 ? issueLength : 3}
                      shouldAnimate={false}
                    />
                  }
                  defaultValue={groupIndex < 5 && subGroupIndex < 2}
                  useIdleTime
                >
                  <KanbanGroup
                    column={subList}
                    lane={lane}
                    issuesMap={issuesMap}
                    groups={groups}
                    displayProperties={displayProperties}
                    sub_group_by={sub_group_by}
                    group_by={group_by}
                    orderBy={orderBy}
                    sub_group_id={sub_group_id}
                    isDragDisabled={isDragDisabled}
                    updateIssue={updateIssue}
                    quickActions={quickActions}
                    enableQuickIssueCreate={enableQuickIssueCreate}
                    quickAddCallback={quickAddCallback}
                    disableIssueCreation={disableIssueCreation}
                    canEditProperties={canEditProperties}
                    scrollableContainerRef={scrollableContainerRef}
                    loadMoreIssues={loadMoreIssues}
                    handleOnDrop={handleOnDrop}
                  />
                </RenderIfVisible>
              )}
            </div>
          );
        })}
    </ContentWrapper>
  );
});
