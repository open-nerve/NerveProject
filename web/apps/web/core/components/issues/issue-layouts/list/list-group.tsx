import type { IssueCreate } from "@nerve/api-client";
/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { Issue } from "@nerve/api-client";

import type { MutableRefObject } from "react";
import { useEffect, useRef, useState } from "react";
import { combine } from "@atlaskit/pragmatic-drag-and-drop/combine";
import { dropTargetForElements } from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import { observer } from "mobx-react";
// nerve imports
import { DRAG_ALLOWED_GROUPS } from "@nerve/constants";
import { useTranslation } from "@nerve/i18n";
import type {
  IGroupByColumn,
  TIssueGroupByOptions,
  TIssueOrderByOptions,
  IIssueDisplayProperties,
  TIssueKanbanFilters,
  IssueChange,
} from "@nerve/types";
import { EIssueLayoutTypes } from "@nerve/types";
import { Row } from "@nerve/ui";
import { cn } from "@nerve/utils";
// components
import { ListLoaderItemRow } from "@/components/ui/loader/layouts/list-layout-loader";
// hooks
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useIntersectionObserver } from "@/hooks/use-intersection-observer";
import { useIssuesStore } from "@/hooks/use-issue-layout-store";
import { useJoinRefusalWarning } from "@/hooks/use-refusal-toast";
// local imports
import { GroupDragOverlay } from "../group-drag-overlay";
import { ListQuickAddIssueButton, QuickAddIssueRoot, useGroupQuickAddPrefill } from "../quick-add";
import type { GroupDropLocation } from "../group-drop";
import { dropRefusal, getDestinationFromDropPayload, getSourceFromDropPayload } from "../group-drop";
import { OrderedRows } from "../row-move";
import { IssueBlocksList } from "./blocks-list";
import { HeaderGroupByCard } from "./headers/group-by-card";
import type { TRenderQuickActions } from "./list-view-types";

interface Props {
  groupIssueIds: string[] | undefined;
  group: IGroupByColumn;
  group_by: TIssueGroupByOptions | null;
  orderBy: TIssueOrderByOptions | undefined;
  getGroupIndex: (groupId: string | undefined) => number;
  updateIssue: ((projectId: string | null, issueId: string, data: IssueChange) => Promise<void>) | undefined;
  quickActions: TRenderQuickActions;
  displayProperties: IIssueDisplayProperties | undefined;
  enableIssueQuickAdd: boolean;
  canEditProperties: (projectId: string | undefined) => boolean;
  containerRef: MutableRefObject<HTMLDivElement | null>;
  quickAddCallback?:
    | ((projectId: string | null | undefined, data: IssueCreate) => Promise<Issue | undefined>)
    | undefined;
  handleOnDrop: (source: GroupDropLocation, destination: GroupDropLocation) => Promise<void>;
  disableIssueCreation?: boolean;
  showEmptyGroup?: boolean;
  loadMoreIssues: (groupId?: string) => void;
  handleCollapsedGroups: (value: string) => void;
  collapsedGroups: TIssueKanbanFilters;
}

export const ListGroup = observer(function ListGroup(props: Props) {
  const {
    groupIssueIds = [],
    group,
    group_by,
    orderBy,
    getGroupIndex,
    updateIssue,
    quickActions,
    displayProperties,
    enableIssueQuickAdd,
    canEditProperties,
    containerRef,
    quickAddCallback,
    handleOnDrop,
    disableIssueCreation,
    showEmptyGroup,
    loadMoreIssues,
    handleCollapsedGroups,
    collapsedGroups,
  } = props;

  const [isDraggingOverColumn, setIsDraggingOverColumn] = useState(false);
  const [dragColumnOrientation, setDragColumnOrientation] = useState<"justify-start" | "justify-end">("justify-start");
  const isExpanded = !collapsedGroups?.group_by.includes(group.id);
  const groupRef = useRef<HTMLDivElement | null>(null);
  const { t } = useTranslation();
  const prefill = useGroupQuickAddPrefill(group);
  const warnRefusal = useJoinRefusalWarning();

  const { issues } = useIssuesStore();
  const {
    issue: { getIssueById },
  } = useIssueDetail();
  const { getGroupIssueCount, getPaginationData, getIssueLoader } = issues;
  const failed = "currentList" in issues && !!issues.currentList?.error;

  const [intersectionElement, setIntersectionElement] = useState<HTMLDivElement | null>(null);

  const groupIssueCount = getGroupIssueCount(group.id, undefined, false) ?? 0;
  const nextCursor = getPaginationData(group.id, undefined)?.nextCursor;
  const isPaginating = getIssueLoader(group.id) === "pagination";

  useIntersectionObserver(
    containerRef,
    isPaginating || failed ? null : intersectionElement,
    loadMoreIssues,
    `100% 0% 100% 0%`
  );

  const shouldLoadMore =
    nextCursor === undefined && groupIssueCount !== undefined && groupIssueIds
      ? groupIssueIds.length < groupIssueCount
      : !!nextCursor;

  const loadMore = (
    <button
      type="button"
      disabled={isPaginating}
      aria-busy={isPaginating}
      className="relative flex h-11 w-full items-center gap-3 border border-transparent border-t-subtle-1 bg-surface-1 p-3 pl-8 text-left text-13 font-medium text-accent-primary hover:text-accent-secondary hover:underline disabled:cursor-wait"
      onClick={() => loadMoreIssues(group.id)}
    >
      {t("common.load_more")} &darr;
    </button>
  );

  const validateEmptyIssueGroups = (issueCount: number = 0) => {
    if (!showEmptyGroup && issueCount <= 0) return false;
    return true;
  };

  useEffect(() => {
    const element = groupRef.current;

    if (!element) return;

    return combine(
      dropTargetForElements({
        element,
        getData: () => ({ groupId: group.id, type: "COLUMN" }),
        onDragEnter: () => {
          setIsDraggingOverColumn(true);
        },
        onDragLeave: () => {
          setIsDraggingOverColumn(false);
        },
        onDragStart: () => {
          setIsDraggingOverColumn(true);
        },
        onDrag: ({ source }) => {
          const sourceGroupId = source?.data?.groupId as string | undefined;
          const currentGroupId = group.id;

          const sourceIndex = getGroupIndex(sourceGroupId);
          const currentIndex = getGroupIndex(currentGroupId);

          if (sourceIndex > currentIndex) {
            setDragColumnOrientation("justify-end");
          } else {
            setDragColumnOrientation("justify-start");
          }
        },
        onDrop: (payload) => {
          setIsDraggingOverColumn(false);
          const source = getSourceFromDropPayload(payload);
          const destination = getDestinationFromDropPayload(payload);

          if (!source || !destination) return;
          // A drop nerve refuses is not sent; the page says nerve's sentence (P7b R4).
          const refusal = dropRefusal(source, destination, getIssueById, {
            groupBy: group_by,
            refusal: group.refusal,
          });
          if (refusal) return warnRefusal(refusal);

          handleOnDrop(source, destination);

          if (!isExpanded) {
            handleCollapsedGroups(group.id);
          }
        },
      })
    );
  }, [
    group,
    group_by,
    getIssueById,
    orderBy,
    getGroupIndex,
    handleOnDrop,
    isExpanded,
    handleCollapsedGroups,
    warnRefusal,
    t,
  ]);
  const isDragAllowed = group_by ? DRAG_ALLOWED_GROUPS.includes(group_by) : true;
  const canOverlayBeVisible = orderBy !== "sort_order";

  const isGroupByCreatedBy = group_by === "created_by";
  const shouldExpand = (!!groupIssueCount && isExpanded) || !group_by;

  return validateEmptyIssueGroups(groupIssueCount) ? (
    <div
      ref={groupRef}
      className={cn(`relative flex flex-shrink-0 flex-col`, {
        "border-accent-strong": isDraggingOverColumn,
      })}
    >
      <Row
        className={cn("w-full flex-shrink-0 border-b border-subtle bg-layer-1 py-1 pr-3 hover:bg-layer-1-hover", {
          "sticky top-0 z-[2]": isExpanded && groupIssueCount > 0,
        })}
      >
        <HeaderGroupByCard
          groupID={group.id}
          groupBy={group_by}
          icon={group.icon}
          title={group.name}
          archived={group.archived}
          refusal={group.refusal}
          count={groupIssueCount}
          issuePayload={group.payload}
          disableIssueCreation={disableIssueCreation || isGroupByCreatedBy}
          isExpanded={isExpanded}
          handleCollapsedGroups={handleCollapsedGroups}
        />
      </Row>
      {shouldExpand && (
        <div className="relative">
          <GroupDragOverlay
            dragColumnOrientation={dragColumnOrientation}
            canOverlayBeVisible={canOverlayBeVisible}
            orderBy={orderBy}
            isDraggingOverColumn={isDraggingOverColumn}
          />
          {groupIssueIds && (
            <OrderedRows
              ordered={isDragAllowed && !canOverlayBeVisible}
              groupId={group.id}
              issues={"currentList" in issues ? issues : undefined}
              drop={handleOnDrop}
            >
              <IssueBlocksList
                issueIds={groupIssueIds}
                groupId={group.id}
                updateIssue={updateIssue}
                quickActions={quickActions}
                displayProperties={displayProperties}
                canEditProperties={canEditProperties}
                containerRef={containerRef}
                isDragAllowed={isDragAllowed}
                canDropOverIssue={!canOverlayBeVisible}
              />
            </OrderedRows>
          )}

          {shouldLoadMore && (
            <>
              {loadMore}
              {isPaginating && <ListLoaderItemRow />}
              {!group_by && <div ref={setIntersectionElement} aria-hidden="true" />}
            </>
          )}

          {enableIssueQuickAdd && !disableIssueCreation && !isGroupByCreatedBy && !group.refusal && (
            <div className="sticky bottom-0 z-[1] w-full flex-shrink-0">
              <QuickAddIssueRoot
                scopeKey={JSON.stringify([group_by, group.id])}
                layout={EIssueLayoutTypes.LIST}
                QuickAddButton={ListQuickAddIssueButton}
                prePopulatedData={prefill}
                containerClassName="border-b border-t border-subtle bg-surface-1 "
                quickAddCallback={quickAddCallback}
              />
            </div>
          )}
        </div>
      )}
    </div>
  ) : null;
});
