/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useParams } from "react-router";
import { getGroupByColumns, usePlanningGroupNames } from "../group-columns";
import type { Issue, IssueCreate } from "@nerve/api-client";
import { nonEmptyGroups, type Group } from "@/lib/issue-list/paged-groups";
import { useContext, type MutableRefObject } from "react";
import { observer } from "mobx-react";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import type { IGroupByColumn, TIssueKanbanFilters, TIssueGroupByOptions, TIssueOrderByOptions } from "@nerve/types";
import { Row } from "@nerve/ui";
// hooks
import { StoreContext } from "@/hooks/store/store-context";
import { useIssueStoreType } from "@/hooks/use-issue-layout-store";
// local imports
import type { GroupDropLocation } from "../group-drop";
import { isWorkspaceLevel, listPageOf } from "@/hooks/list-pages";
import { KanBan } from "./default";
import { HeaderGroupByCard } from "./headers/group-by-card";
import { HeaderSubGroupByCard } from "./headers/sub-group-by-card";

interface ISubGroupSwimlaneHeader {
  disableIssueCreation?: boolean;
  collapsedGroups: TIssueKanbanFilters;
  group_by: TIssueGroupByOptions | undefined;
  getGroupIssueCount: (
    groupId: string | undefined,
    subGroupId: string | undefined,
    isSubGroupCumulative: boolean
  ) => number | undefined;
  handleCollapsedGroups: (toggle: "group_by" | "sub_group_by", value: string) => void;
  list: IGroupByColumn[];
  sub_group_by: TIssueGroupByOptions | undefined;
}

const SubGroupSwimlaneHeader = observer(function SubGroupSwimlaneHeader({
  disableIssueCreation,
  collapsedGroups,
  getGroupIssueCount,
  group_by,
  handleCollapsedGroups,
  list,
  sub_group_by,
}: ISubGroupSwimlaneHeader) {
  return (
    <div className="relative flex h-max min-h-full w-full items-center gap-4">
      {list &&
        list.length > 0 &&
        list.map((_list: IGroupByColumn) => (
          <div key={`${sub_group_by}_${_list.id}`} className="flex w-[350px] flex-shrink-0 flex-col">
            <HeaderGroupByCard
              sub_group_by={sub_group_by}
              group_by={group_by}
              column_id={_list.id}
              icon={_list.icon}
              title={_list.name}
              archived={_list.archived}
              refusal={_list.refusal}
              count={getGroupIssueCount(_list.id, undefined, false) ?? 0}
              collapsedGroups={collapsedGroups}
              handleCollapsedGroups={handleCollapsedGroups}
              issuePayload={_list.payload}
              disableIssueCreation={disableIssueCreation || group_by === "created_by"}
            />
          </div>
        ))}
    </div>
  );
});

interface ISubGroupSwimlane extends ISubGroupSwimlaneHeader {
  collapsedGroups: TIssueKanbanFilters;
  disableIssueCreation?: boolean;
  enableQuickIssueCreate: boolean;
  getGroupIssueCount: (
    groupId: string | undefined,
    subGroupId: string | undefined,
    isSubGroupCumulative: boolean
  ) => number | undefined;
  groups: ReadonlyMap<string, Group>;
  handleCollapsedGroups: (toggle: "group_by" | "sub_group_by", value: string) => void;
  handleOnDrop: (source: GroupDropLocation, destination: GroupDropLocation) => Promise<void>;
  loadMoreIssues: (groupId?: string, subGroupId?: string) => void;
  orderBy: TIssueOrderByOptions | undefined;
  quickAddCallback?: (projectId: string | null | undefined, data: IssueCreate) => Promise<Issue | undefined>;
  scrollableContainerRef?: MutableRefObject<HTMLDivElement | null>;
  showEmptyGroup: boolean;
}

const SubGroupSwimlane = observer(function SubGroupSwimlane(props: ISubGroupSwimlane) {
  const {
    collapsedGroups,
    disableIssueCreation,
    enableQuickIssueCreate,
    getGroupIssueCount,
    group_by,
    groups,
    handleCollapsedGroups,
    handleOnDrop,
    list,
    loadMoreIssues,
    orderBy,
    quickAddCallback,
    scrollableContainerRef,
    showEmptyGroup,
    sub_group_by,
  } = props;

  return (
    <div className="relative h-max min-h-full w-full">
      {list &&
        list.length > 0 &&
        list.map((_list: IGroupByColumn, subGroupIndex) => (
          <div key={_list.id} className="flex flex-shrink-0 flex-col">
            <div className="sticky top-[50px] z-[3] flex w-full items-center border-y-[0.5px] border-subtle bg-layer-1 py-1">
              <Row className="sticky left-0 flex-shrink-0">
                <HeaderSubGroupByCard
                  column_id={_list.id}
                  icon={_list.icon}
                  title={_list.name}
                  archived={_list.archived}
                  count={getGroupIssueCount(undefined, _list.id, true) ?? 0}
                  collapsedGroups={collapsedGroups}
                  handleCollapsedGroups={handleCollapsedGroups}
                  sub_group_by={sub_group_by}
                />
              </Row>
            </div>

            {!collapsedGroups?.sub_group_by.includes(_list.id) && (
              <div className="relative">
                <KanBan
                  groups={groups}
                  getGroupIssueCount={getGroupIssueCount}
                  sub_group_by={sub_group_by}
                  group_by={group_by}
                  sub_group_id={_list.id}
                  subGroupIndex={subGroupIndex}
                  collapsedGroups={collapsedGroups}
                  handleCollapsedGroups={handleCollapsedGroups}
                  showEmptyGroup={showEmptyGroup}
                  enableQuickIssueCreate={enableQuickIssueCreate}
                  disableIssueCreation={disableIssueCreation}
                  quickAddCallback={quickAddCallback}
                  scrollableContainerRef={scrollableContainerRef}
                  loadMoreIssues={loadMoreIssues}
                  handleOnDrop={handleOnDrop}
                  orderBy={orderBy}
                />
              </div>
            )}
          </div>
        ))}
    </div>
  );
});

export interface IKanBanSwimLanes {
  collapsedGroups: TIssueKanbanFilters;
  disableIssueCreation?: boolean;
  enableQuickIssueCreate: boolean;
  getGroupIssueCount: (
    groupId: string | undefined,
    subGroupId: string | undefined,
    isSubGroupCumulative: boolean
  ) => number | undefined;
  group_by: TIssueGroupByOptions | undefined;
  groups: ReadonlyMap<string, Group>;
  handleCollapsedGroups: (toggle: "group_by" | "sub_group_by", value: string) => void;
  handleOnDrop: (source: GroupDropLocation, destination: GroupDropLocation) => Promise<void>;
  loadMoreIssues: (groupId?: string, subGroupId?: string) => void;
  orderBy: TIssueOrderByOptions | undefined;
  quickAddCallback?: (projectId: string | null | undefined, data: IssueCreate) => Promise<Issue | undefined>;
  scrollableContainerRef?: MutableRefObject<HTMLDivElement | null>;
  showEmptyGroup: boolean;
  sub_group_by: TIssueGroupByOptions | undefined;
}

export const KanBanSwimLanes = observer(function KanBanSwimLanes(props: IKanBanSwimLanes) {
  const {
    groups,
    getGroupIssueCount,
    sub_group_by,
    group_by,
    orderBy,
    collapsedGroups,
    handleCollapsedGroups,
    loadMoreIssues,
    showEmptyGroup,
    handleOnDrop,
    disableIssueCreation,
    enableQuickIssueCreate,
    quickAddCallback,
    scrollableContainerRef,
  } = props;
  const { t } = useTranslation();
  // store hooks
  const stores = useContext(StoreContext);
  const storeType = listPageOf(useIssueStoreType());
  const { workspaceSlug, projectId } = useParams();
  // derived values: both levels have the groups with work items, an archived cycle's or module's too (P7b spec 2.4)
  const groupIds = nonEmptyGroups(groups);
  const subgroupIds = [...new Set([...groups.values()].flatMap((group) => nonEmptyGroups(group.subgroups)))];
  usePlanningGroupNames(workspaceSlug, projectId, group_by, groupIds);
  usePlanningGroupNames(workspaceSlug, projectId, sub_group_by, subgroupIds);
  const groupByList = getGroupByColumns({
    stores,
    t,
    groupBy: group_by,
    includeNone: true,
    isWorkspaceLevel: isWorkspaceLevel(storeType),
    groupIds,
    workspaceSlug,
    projectId,
  });
  const subGroupByList = getGroupByColumns({
    stores,
    t,
    groupBy: sub_group_by,
    includeNone: true,
    isWorkspaceLevel: isWorkspaceLevel(storeType),
    groupIds: subgroupIds,
    workspaceSlug,
    projectId,
  });

  if (!groupByList || !subGroupByList) return null;

  const drawn = (list: IGroupByColumn[], ids: string[]) =>
    showEmptyGroup ? list : list.filter(({ id }) => ids.includes(id));

  return (
    <div className="relative">
      <Row className="sticky top-0 z-[4] h-[50px] bg-surface-2">
        <SubGroupSwimlaneHeader
          disableIssueCreation={disableIssueCreation}
          getGroupIssueCount={getGroupIssueCount}
          group_by={group_by}
          sub_group_by={sub_group_by}
          collapsedGroups={collapsedGroups}
          handleCollapsedGroups={handleCollapsedGroups}
          list={drawn(groupByList, groupIds)}
        />
      </Row>

      {sub_group_by && (
        <SubGroupSwimlane
          list={drawn(subGroupByList, subgroupIds)}
          groups={groups}
          getGroupIssueCount={getGroupIssueCount}
          group_by={group_by}
          sub_group_by={sub_group_by}
          orderBy={orderBy}
          collapsedGroups={collapsedGroups}
          handleCollapsedGroups={handleCollapsedGroups}
          loadMoreIssues={loadMoreIssues}
          showEmptyGroup={showEmptyGroup}
          handleOnDrop={handleOnDrop}
          disableIssueCreation={disableIssueCreation}
          enableQuickIssueCreate={enableQuickIssueCreate}
          quickAddCallback={quickAddCallback}
          scrollableContainerRef={scrollableContainerRef}
        />
      )}
    </div>
  );
});
