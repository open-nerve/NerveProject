/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { Issue } from "@nerve/api-client";

import type { MutableRefObject } from "react";
import { useEffect, useRef, useState } from "react";
import { combine } from "@atlaskit/pragmatic-drag-and-drop/combine";
import { draggable, dropTargetForElements } from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import { attachClosestEdge, extractClosestEdge } from "@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge";
import type { Edge } from "@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge";
import { observer } from "mobx-react";
import { useParams } from "react-router";
// nerve helpers
import { MoreHorizontalOutline } from "@makeplane/propel/icons";
import { useOutsideClickDetector } from "@nerve/hooks";
import { useTranslation } from "@nerve/i18n";
// types
import { TOAST_TYPE, setToast } from "@nerve/propel/toast";
import { Tooltip } from "@makeplane/propel/components/tooltip";
// ui
import { DropIndicator } from "@nerve/ui";
import { cn, generateWorkItemLink } from "@nerve/utils";
// components
import { RowLink } from "@/components/common/row-link";
import RenderIfVisible from "@/components/core/render-if-visible-HOC";
import { HIGHLIGHT_CLASS } from "@/hooks/use-drop-highlight";
import { getIssueBlockId } from "@/components/issues/issue-layouts/utils";
import { IssueIdentifier } from "@/components/issues/issue-detail/issue-identifier";
// hooks
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useKanbanView } from "@/hooks/store/use-kanban-view";
import { useProject } from "@/hooks/store/use-project";
import useIssuePeekOverviewRedirection from "@/components/issues/peek-overview/use-issue-peek-overview-redirection";
import { usePlatformOS } from "@/hooks/use-platform-os";
// local components
import { IssueProperties } from "../properties/all-properties";
import { useRowCapabilities } from "../use-row-capabilities";

interface IssueBlockProps {
  issueId: string;
  groupId: string;
  subGroupId?: string;
  draggableId: string;
  canDropOverIssue: boolean;
  canDragIssuesInCurrentGrouping: boolean;
  scrollableContainerRef?: MutableRefObject<HTMLDivElement | null>;
  shouldRenderByDefault?: boolean;
}

interface IssueDetailsBlockProps {
  cardRef: React.RefObject<HTMLElement | null>;
  issue: Issue;
  isReadOnly: boolean;
}

const KanbanIssueDetailsBlock = observer(function KanbanIssueDetailsBlock(props: IssueDetailsBlockProps) {
  const { cardRef, issue, isReadOnly } = props;
  // hooks
  const { displayProperties, updateIssue, quickActions } = useRowCapabilities();
  const { isMobile } = usePlatformOS();

  const customActionButton = <MoreHorizontalOutline className="h-3.5 w-3.5" />;

  return (
    <>
      <div
        className={cn("absolute right-3 rounded-sm p-1 has-[[aria-expanded=true]]:bg-layer-1", {
          // beside the identifier, and beside the name without one
          "top-2": displayProperties?.key,
          "top-4": !displayProperties?.key,
          "opacity-0 group-hover/kanban-block:opacity-100 focus-within:opacity-100 has-[[aria-expanded=true]]:opacity-100":
            !isMobile,
        })}
      >
        {quickActions({
          issue,
          parentRef: cardRef,
          customActionButton,
        })}
      </div>

      <IssueProperties
        className="flex flex-wrap items-center gap-2 pt-1.5 whitespace-nowrap text-tertiary"
        issue={issue}
        displayProperties={displayProperties}
        updateIssue={updateIssue}
        isReadOnly={isReadOnly}
      />
    </>
  );
});

export const KanbanIssueBlock = observer(function KanbanIssueBlock(props: IssueBlockProps) {
  const {
    issueId,
    groupId,
    subGroupId,
    canDropOverIssue,
    canDragIssuesInCurrentGrouping,
    scrollableContainerRef,
    shouldRenderByDefault,
  } = props;

  const { canEditProperties, displayProperties } = useRowCapabilities();
  const { t } = useTranslation();
  const cardRef = useRef<HTMLDivElement | null>(null);
  // router
  const { workspaceSlug } = useParams();
  // hooks
  const { getProjectIdentifierById } = useProject();
  const {
    getIsIssuePeeked,
    issue: { getIssueById },
  } = useIssueDetail();
  const { handleRedirection } = useIssuePeekOverviewRedirection();
  const { isMobile } = usePlatformOS();

  // handlers
  const handleIssuePeekOverview = (issue: Issue, trigger: HTMLElement) =>
    handleRedirection(workspaceSlug, issue, isMobile, undefined, trigger);

  const issue = getIssueById(issueId);

  const { beginDrag } = useKanbanView();

  const [dropEdge, setDropEdge] = useState<Edge | null>(null);
  const [isCurrentBlockDragging, setIsCurrentBlockDragging] = useState(false);

  const canEditIssueProperties = canEditProperties(issue?.project_id ?? undefined);

  const isDragAllowed = canDragIssuesInCurrentGrouping && canEditIssueProperties;
  const projectIdentifier = getProjectIdentifierById(issue?.project_id);

  const workItemLink = generateWorkItemLink({
    workspaceSlug,
    projectId: issue?.project_id,
    issueId,
    projectIdentifier,
    sequenceId: issue?.sequence_id,
    isArchived: !!issue?.archived_at,
  });

  useOutsideClickDetector(cardRef, () => {
    cardRef?.current?.classList?.remove(HIGHLIGHT_CLASS);
  });

  // Make Issue block both as as Draggable and,
  // as a DropTarget for other issues being dragged to get the location of drop
  useEffect(() => {
    const element = cardRef.current;

    if (!element) return;

    let finishDrag: (() => void) | undefined;
    const unregister = combine(
      draggable({
        element,
        dragHandle: element,
        canDrag: () => isDragAllowed,
        getInitialData: () => ({ id: issue?.id, type: "ISSUE" }),
        onDragStart: () => {
          setIsCurrentBlockDragging(true);
          finishDrag?.();
          finishDrag = beginDrag(issueId);
        },
        onDrop: () => {
          finishDrag?.();
          setIsCurrentBlockDragging(false);
        },
      }),
      dropTargetForElements({
        element,
        canDrop: ({ source }) => source?.data?.id !== issue?.id && canDropOverIssue,
        getData: ({ input }) =>
          attachClosestEdge({ id: issue?.id, type: "ISSUE" }, { input, element, allowedEdges: ["top", "bottom"] }),
        onDragEnter: ({ self }) => setDropEdge(extractClosestEdge(self.data)),
        onDrag: ({ self }) => setDropEdge(extractClosestEdge(self.data)),
        onDragLeave: () => {
          setDropEdge(null);
        },
        onDrop: () => {
          setDropEdge(null);
        },
      })
    );
    return () => {
      unregister();
      finishDrag?.();
      setIsCurrentBlockDragging(false);
    };
  }, [issueId, issue?.id, isDragAllowed, canDropOverIssue, beginDrag]);

  if (!issue) return null;

  return (
    <>
      <DropIndicator isVisible={!isCurrentBlockDragging && dropEdge === "top"} />
      <div
        data-issue-id={issueId}
        // make Z-index higher at the beginning of drag, to have a issue drag image of issue block without any overlaps
        className={cn("group/kanban-block relative mb-2", { "z-[1]": isCurrentBlockDragging })}
        onDragStart={() => {
          if (isDragAllowed) setIsCurrentBlockDragging(true);
          else {
            setToast({
              type: TOAST_TYPE.WARNING,
              title: t("issue.drag.refused.title"),
              message: !canEditIssueProperties ? t("issue.drag.refused.not_allowed") : t("issue.drag.refused.grouping"),
            });
          }
        }}
      >
        <div
          id={getIssueBlockId(issueId, groupId, subGroupId)}
          ref={cardRef}
          data-linked-row
          className={cn(
            "relative w-full scroll-my-12 rounded-lg border border-subtle bg-layer-2 p-3 text-13 shadow-raised-100 transition-all hover:border-strong hover:shadow-raised-200",
            { "hover:cursor-pointer": isDragAllowed },
            { "border border-accent-strong hover:border-accent-strong": getIsIssuePeeked(issue.id) },
            { "bg-layer-1": isCurrentBlockDragging }
          )}
        >
          <RenderIfVisible
            classNames="flex flex-col gap-2"
            root={scrollableContainerRef}
            defaultHeight="100px"
            horizontalOffset={100}
            verticalOffset={200}
            defaultValue={shouldRenderByDefault}
          >
            {(isInSight) => (
              <>
                {isInSight && (
                  <div>
                    {issue.project_id && (
                      <IssueIdentifier
                        issueId={issueId}
                        projectId={issue.project_id}
                        size="xs"
                        variant="tertiary"
                        displayProperties={displayProperties}
                      />
                    )}
                  </div>
                )}
                {/* out of sight it is a link still, the same one, which the keyboard and a screen reader come to */}
                <RowLink
                  href={workItemLink}
                  onClick={(event) => handleIssuePeekOverview(issue, event.currentTarget)}
                  className="before:-inset-px before:rounded-lg"
                >
                  {isInSight ? (
                    <Tooltip label={issue.name} layout="stacked" disabled={isMobile}>
                      <div className="relative line-clamp-1 w-full text-body-sm-medium text-primary">
                        <span>{issue.name}</span>
                      </div>
                    </Tooltip>
                  ) : (
                    <span className="sr-only">{issue.name}</span>
                  )}
                </RowLink>
                {isInSight && (
                  <KanbanIssueDetailsBlock cardRef={cardRef} issue={issue} isReadOnly={!canEditIssueProperties} />
                )}
              </>
            )}
          </RenderIfVisible>
        </div>
      </div>
      <DropIndicator isVisible={!isCurrentBlockDragging && dropEdge === "bottom"} />
    </>
  );
});
