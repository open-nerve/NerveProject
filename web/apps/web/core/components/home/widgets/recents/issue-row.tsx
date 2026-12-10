/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useRef } from "react";
import type { MouseEvent } from "react";
import { observer } from "mobx-react";
import { useNavigate } from "react-router";
import { Tooltip } from "@makeplane/propel/components/tooltip";
import { WorkItemsOutline } from "@makeplane/propel/icons";
// nerve imports
import type { RecentVisit, RecentVisitIssue } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
import { PriorityIcon, StateGroupIcon } from "@nerve/propel/icons";
import { calculateTimeAgo, generateWorkItemLink } from "@nerve/utils";
// components
import { ListItem } from "@/components/core/list";
import { ButtonAvatars } from "@/components/dropdowns/member/avatar";
import { openIssuePeek } from "@/components/issues/peek-overview/selection";
// hooks
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useProject } from "@/hooks/store/use-project";
import { useProjectState } from "@/hooks/store/use-project-state";
// lib
import { joinedAndUnarchived } from "@/lib/project-scope";

type Props = {
  /** The route's workspace's slug, whose home lists the visit. */
  workspaceSlug: string;
  /** The visit of a work item, as nerve listed it. */
  visit: RecentVisit;
  /** Its work item now (the visit's issue). */
  issue: RecentVisitIssue;
};

/**
 * A work item's row of the home's Recents (M7/P7 spec 2.9, R13, R14): its number and name,
 * how long ago it was visited; its state while the state store gives it, its priority and its assignees, read-only. Its
 * link is the work item's page (ControlLink): Ctrl/⌘ and the middle button are the browser's, the link in a new tab;
 * any other click peeks at it in the home's peek when the project store gives its project, not archived, the caller
 * its member (joinedAndUnarchived), as it gives it at the click; else, an archived project's work item (the store may
 * hold the project, once the projects page read its archived list), one of a project he left or never read, the click
 * follows the link. Never by his role in the project: that one does not tell an archived project (re-98 m4).
 */
export const RecentIssueRow = observer(function RecentIssueRow({ workspaceSlug, visit, issue }: Props) {
  const { project } = visit;
  // refs
  const ref = useRef<HTMLDivElement>(null);
  // router
  const navigate = useNavigate();
  // store hooks
  const detail = useIssueDetail();
  const { getProjectById } = useProject();
  const { t } = useTranslation();
  // derived values
  const link = generateWorkItemLink({
    workspaceSlug,
    projectId: project.id,
    issueId: issue.id,
    projectIdentifier: project.identifier,
    sequenceId: issue.sequence_id,
  });
  const priority = `${t("priority")}: ${t(issue.priority)}`;

  const open = (event: MouseEvent<HTMLAnchorElement>) => {
    const held = getProjectById(project.id);
    if (held && joinedAndUnarchived(held))
      openIssuePeek(detail, { workspaceSlug, projectId: project.id, issueId: issue.id }, event.currentTarget);
    else void navigate(link);
  };

  return (
    <ListItem
      title={issue.name}
      itemLink={link}
      onItemClick={open}
      prependTitleElement={
        <div className="flex items-center justify-center gap-2">
          <div className="grid size-8 flex-shrink-0 place-items-center rounded-sm bg-layer-2">
            <WorkItemsOutline aria-hidden="true" className="size-4 text-tertiary" />
          </div>
          <div className="text-13 font-medium whitespace-nowrap text-placeholder">
            {project.identifier}-{issue.sequence_id}
          </div>
        </div>
      }
      appendTitleElement={
        <div className="flex-shrink-0 text-11 font-medium text-placeholder">{calculateTimeAgo(visit.visited_at)}</div>
      }
      actionableItems={
        <div className="flex items-center gap-4">
          <IssueState stateId={issue.state_id} />
          <Tooltip label={priority}>
            <span role="img" aria-label={priority} className="flex">
              <PriorityIcon priority={issue.priority} withContainer size={12} />
            </span>
          </Tooltip>
          {issue.assignee_ids.length > 0 && (
            <div className="h-5">
              <ButtonAvatars userIds={issue.assignee_ids} />
            </div>
          )}
        </div>
      }
      parentRef={ref}
      className="my-auto border-none !px-2 py-3"
    />
  );
});

/**
 * The work item's state, as the state store gives it: of a project the caller is a member of, not archived, from the
 * workspace's catalog (use-workspace-fetch.ts); of an archived one of his, from its own list, which the Recents read
 * (ArchivedProjectStates; M8 P5 spec §2.9); none until then, nor for a project he is no member of.
 */
const IssueState = observer(function IssueState({ stateId }: { stateId: string }) {
  const { getStateById } = useProjectState();
  const { t } = useTranslation();
  const state = getStateById(stateId);
  if (!state) return null;
  const label = `${t("state")}: ${state.name}`;
  return (
    <Tooltip label={label}>
      <span role="img" aria-label={label} className="flex">
        <StateGroupIcon stateGroup={state.group} color={state.color} className="size-4" />
      </span>
    </Tooltip>
  );
});
