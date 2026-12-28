/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { MutableRefObject } from "react";
import { useEffect, useRef, useState } from "react";
import { combine } from "@atlaskit/pragmatic-drag-and-drop/combine";
import { dropTargetForElements } from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import { attachClosestEdge, extractClosestEdge } from "@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge";
import { observer } from "mobx-react";
// nerve helpers
import { useOutsideClickDetector } from "@nerve/hooks";
// types
// components
import { DropIndicator } from "@nerve/ui";
import RenderIfVisible from "@/components/core/render-if-visible-HOC";
import { ListLoaderItemRow } from "@/components/ui/loader/layouts/list-layout-loader";
// hooks
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { usePlatformOS } from "@/hooks/use-platform-os";
// types
import { HIGHLIGHT_CLASS } from "@/hooks/use-drop-highlight";
import { getIssueBlockId } from "../utils";
import { IssueBlock } from "./block";
import { useRowExpansion } from "../row-expansion";
import { OrderedRows } from "../row-move";
import { useRegisterIdentifierWidth } from "./identifier-width";

type Props = {
  issueId: string;
  nestingLevel: number;
  /** The DOM id of the row that this one is open under. */
  parentBlockId?: string;
  spacingLeft?: number;
  containerRef: MutableRefObject<HTMLDivElement | null>;
  groupId: string;
  isDragAllowed: boolean;
  canDropOverIssue: boolean;
  isParentIssueBeingDragged?: boolean;
  isLastChild?: boolean;
  shouldRenderByDefault?: boolean;
};

// The function has a name of its own: by the const's, the rows inside would be it and not its observer, and never drawn
// again as what is under them is read.
export const IssueBlockRoot = observer(function IssueBlockWithChildren(props: Props) {
  const {
    issueId,
    groupId,
    nestingLevel,
    parentBlockId,
    spacingLeft = 14,
    containerRef,
    isDragAllowed,
    canDropOverIssue,
    isParentIssueBeingDragged = false,
    isLastChild = false,
    shouldRenderByDefault,
  } = props;
  // states
  const [isExpanded, setExpanded] = useRowExpansion(JSON.stringify([groupId, issueId, nestingLevel]));
  const [instruction, setInstruction] = useState<"DRAG_OVER" | "DRAG_BELOW" | undefined>(undefined);
  const [isCurrentBlockDragging, setIsCurrentBlockDragging] = useState(false);
  // ref
  const issueBlockRef = useRef<HTMLDivElement | null>(null);
  // hooks
  const { isMobile } = usePlatformOS();
  // store hooks
  const {
    issue: { getIssueById, isMadeLast },
    subIssues: subIssuesStore,
  } = useIssueDetail();
  const issue = getIssueById(issueId);

  useRegisterIdentifierWidth(issue);

  const isSubIssue = nestingLevel !== 0;

  useEffect(() => {
    const blockElement = issueBlockRef.current;

    if (!blockElement) return;

    return combine(
      dropTargetForElements({
        element: blockElement,
        canDrop: ({ source }) => source?.data?.id !== issueId && !isSubIssue && canDropOverIssue,
        getData: ({ input, element }) => {
          const data = { id: issueId, type: "ISSUE" };

          return attachClosestEdge(data, { input, element, allowedEdges: ["top", "bottom"] });
        },
        onDrag: ({ self }) => {
          const edge = extractClosestEdge(self.data);
          setInstruction(edge === "bottom" ? "DRAG_BELOW" : edge === "top" ? "DRAG_OVER" : undefined);
        },
        onDragLeave: () => {
          setInstruction(undefined);
        },
        onDrop: () => {
          setInstruction(undefined);
        },
      })
    );
    // issue?.id: the row goes while its work item is not shown, and comes back as another element
  }, [issueId, issue?.id, issueBlockRef, isSubIssue, canDropOverIssue, setInstruction]);

  useOutsideClickDetector(issueBlockRef, () => {
    issueBlockRef?.current?.classList?.remove(HIGHLIGHT_CLASS);
  });

  if (!issue) return null;

  const subIssues = subIssuesStore.subIssuesByIssueId(issueId);
  const blockId = getIssueBlockId(issueId, groupId, parentBlockId);
  return (
    // clear of the group's header and its quick add, which stay over the rows as they scroll
    <div className="relative scroll-my-12" ref={issueBlockRef} id={blockId}>
      <DropIndicator classNames="absolute top-0 z-[2]" isVisible={instruction === "DRAG_OVER"} />
      <RenderIfVisible
        key={`${issueId}`}
        root={containerRef}
        classNames={`relative ${isLastChild && !isExpanded ? "" : "border-b border-b-subtle"}`}
        verticalOffset={100}
        defaultValue={shouldRenderByDefault || isMadeLast(issueId)}
        placeholderChildren={<ListLoaderItemRow shouldAnimate={false} renderForPlaceHolder defaultPropertyCount={4} />}
        shouldRecordHeights={isMobile}
      >
        <IssueBlock
          issueId={issueId}
          groupId={groupId}
          isExpanded={isExpanded}
          setExpanded={setExpanded}
          nestingLevel={nestingLevel}
          spacingLeft={spacingLeft}
          canDrag={!isSubIssue && isDragAllowed}
          isCurrentBlockDragging={isParentIssueBeingDragged || isCurrentBlockDragging}
          setIsCurrentBlockDragging={setIsCurrentBlockDragging}
        />
      </RenderIfVisible>

      {isExpanded && (
        // these rows are no rows of the group's, which one of these work items may have too
        <OrderedRows ordered={false}>
          {subIssues?.map((subIssueId) => (
            <IssueBlockRoot
              key={`${subIssueId}`}
              issueId={subIssueId}
              nestingLevel={nestingLevel + 1}
              parentBlockId={blockId}
              spacingLeft={spacingLeft + 12}
              containerRef={containerRef}
              groupId={groupId}
              isDragAllowed={isDragAllowed}
              canDropOverIssue={canDropOverIssue}
              isParentIssueBeingDragged={isParentIssueBeingDragged || isCurrentBlockDragging}
              shouldRenderByDefault={isExpanded}
            />
          ))}
        </OrderedRows>
      )}
      <DropIndicator classNames="absolute bottom-0 z-[2]" isVisible={instruction === "DRAG_BELOW"} />
    </div>
  );
});
