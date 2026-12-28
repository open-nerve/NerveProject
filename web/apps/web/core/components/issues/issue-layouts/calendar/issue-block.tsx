/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { Issue } from "@nerve/api-client";

import { useEffect, useRef, useState, forwardRef } from "react";
import { observer } from "mobx-react";
import { useParams } from "react-router";
import { MoreHorizontalOutline } from "@makeplane/propel/icons";
// nerve imports
import { Popover } from "@nerve/propel/popover";

import { cn, generateWorkItemLink } from "@nerve/utils";
// hooks
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useProject } from "@/hooks/store/use-project";
import { useProjectState } from "@/hooks/store/use-project-state";
import useIssuePeekOverviewRedirection from "@/components/issues/peek-overview/use-issue-peek-overview-redirection";
import { usePlatformOS } from "@/hooks/use-platform-os";
// components
import { RowLink } from "@/components/common/row-link";
import { IssueIdentifier } from "@/components/issues/issue-detail/issue-identifier";
// local components
import { WorkItemPreviewCard } from "../../preview-card";
import { useRowCapabilities } from "../use-row-capabilities";

type Props = {
  issue: Issue;
  /** The card's DOM id (getIssueBlockId). */
  blockId?: string;
  isDragging?: boolean;
};

export const CalendarIssueBlock = observer(
  forwardRef(function CalendarIssueBlock(props: Props, ref: React.ForwardedRef<HTMLDivElement>) {
    const { issue, blockId, isDragging = false } = props;
    const { displayProperties, quickActions } = useRowCapabilities();
    const [previewOpen, setPreviewOpen] = useState(false);
    useEffect(() => {
      if (isDragging) setPreviewOpen(false);
    }, [isDragging]);
    // refs
    const blockRef = useRef(null);
    const menuActionRef = useRef<HTMLSpanElement | null>(null);
    // hooks
    const { workspaceSlug } = useParams();
    const { getProjectStates } = useProjectState();
    const { getIsIssuePeeked } = useIssueDetail();
    const { handleRedirection } = useIssuePeekOverviewRedirection();
    const { isMobile } = usePlatformOS();
    const { getProjectIdentifierById } = useProject();

    const stateColor = getProjectStates(issue?.project_id)?.find((state) => state?.id == issue?.state_id)?.color || "";
    const projectIdentifier = getProjectIdentifierById(issue?.project_id);

    // handlers
    const handleIssuePeekOverview = (peekIssue: Issue, trigger: HTMLElement) =>
      handleRedirection(workspaceSlug, peekIssue, isMobile, undefined, trigger);

    const customActionButton = (
      <span ref={menuActionRef} className="block w-full rounded-sm p-1">
        <MoreHorizontalOutline className="h-3.5 w-3.5" />
      </span>
    );

    const isMenuActionRefAboveScreenBottom =
      typeof window !== "undefined" &&
      menuActionRef?.current &&
      menuActionRef?.current?.getBoundingClientRect().bottom < window.innerHeight - 220;

    const placement = isMenuActionRefAboveScreenBottom ? "bottom-end" : "top-end";

    const workItemLink = generateWorkItemLink({
      workspaceSlug,
      projectId: issue?.project_id,
      issueId: issue?.id,
      projectIdentifier,
      sequenceId: issue?.sequence_id,
      isArchived: !!issue?.archived_at,
    });

    return (
      <Popover
        delay={100}
        openOnHover={!isDragging}
        open={previewOpen && !isDragging}
        onOpenChange={(open) => setPreviewOpen(open && !isDragging && !isMobile)}
      >
        <Popover.HoverTrigger
          className="w-full"
          render={
            <div
              id={blockId}
              data-issue-id={issue.id}
              className="relative block w-full rounded-sm border-b border-subtle text-13 text-primary hover:border-subtle-1 md:border-[1px]"
              ref={ref}
            >
              <div
                ref={blockRef}
                className={cn(
                  "group/calendar-block flex h-10 w-full items-center justify-between gap-1.5 rounded-sm px-4 py-1.5 md:h-8 md:px-1",
                  {
                    "border-accent-strong bg-surface-2 shadow-raised-200": isDragging,
                    "bg-surface-1 hover:bg-surface-2": !isDragging,
                    "border border-accent-strong hover:border-accent-strong": getIsIssuePeeked(issue.id),
                  }
                )}
              >
                <div className="flex h-full items-center gap-1.5 truncate">
                  <RowLink
                    href={workItemLink}
                    onClick={(event) => handleIssuePeekOverview(issue, event.currentTarget)}
                    className="order-last min-w-0 before:rounded-sm md:before:-inset-px"
                    disabled={isMobile}
                  >
                    <div className="truncate text-13 font-medium md:text-11 md:font-regular">{issue.name}</div>
                  </RowLink>
                  <span
                    className="h-full w-0.5 flex-shrink-0 rounded-sm"
                    style={{
                      backgroundColor: stateColor,
                    }}
                  />
                  {issue.project_id && (
                    <IssueIdentifier
                      issueId={issue.id}
                      projectId={issue.project_id}
                      size="xs"
                      variant="tertiary"
                      displayProperties={displayProperties}
                    />
                  )}
                </div>
                <div
                  className={cn("size-5 flex-shrink-0 rounded-sm has-[[aria-expanded=true]]:bg-layer-1-active", {
                    "opacity-0 group-hover/calendar-block:opacity-100 focus-within:opacity-100 has-[[aria-expanded=true]]:opacity-100":
                      !isMobile,
                  })}
                >
                  {quickActions({
                    issue,
                    parentRef: blockRef,
                    customActionButton,
                    placement,
                  })}
                </div>
              </div>
            </div>
          }
        />
        <Popover.Panel side="bottom" align="start">
          <>
            {issue.project_id && (
              <WorkItemPreviewCard
                projectId={issue.project_id}
                stateDetails={{
                  id: issue.state_id ?? undefined,
                }}
                workItem={issue}
              />
            )}
          </>
        </Popover.Panel>
      </Popover>
    );
  })
);

CalendarIssueBlock.displayName = "CalendarIssueBlock";
