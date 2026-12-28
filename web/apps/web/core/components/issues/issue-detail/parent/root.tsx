/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { Issue } from "@nerve/api-client";

import { observer } from "mobx-react";
import { MinusCircle } from "lucide-react";
import { useTranslation } from "@nerve/i18n";

// component
import { IssueIdentifier } from "@/components/issues/issue-detail/issue-identifier";
// ui
import { ControlLink, CustomMenu } from "@nerve/ui";
// helpers
import { generateWorkItemLink } from "@nerve/utils";
// hooks
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useProject } from "@/hooks/store/use-project";
import { useProjectState } from "@/hooks/store/use-project-state";
import useIssuePeekOverviewRedirection from "@/components/issues/peek-overview/use-issue-peek-overview-redirection";
import { usePlatformOS } from "@/hooks/use-platform-os";
// types
import type { TIssueOperations } from "../use-issue-operations";
import { IssueParentSiblings } from "./siblings";

export type TIssueParentDetail = {
  workspaceSlug: string;
  projectId: string;
  issueId: string;
  issue: Issue;
  issueOperations: TIssueOperations;
  disabled: boolean;
};

export const IssueParentDetail = observer(function IssueParentDetail(props: TIssueParentDetail) {
  const { workspaceSlug, projectId, issueId, issue, issueOperations, disabled } = props;
  const { t } = useTranslation();
  // hooks
  const {
    issue: { getIssueById },
  } = useIssueDetail();
  const { getProjectStates } = useProjectState();
  const { handleRedirection } = useIssuePeekOverviewRedirection();
  const { isMobile } = usePlatformOS();
  const { getProjectIdentifierById } = useProject();

  // derived values
  const parentIssue = issue.parent_id ? getIssueById(issue.parent_id) : undefined;
  const projectIdentifier = getProjectIdentifierById(parentIssue?.project_id);

  const issueParentState = getProjectStates(parentIssue?.project_id)?.find(
    (state) => state?.id === parentIssue?.state_id
  );
  const stateColor = issueParentState?.color || undefined;

  if (!issue.parent_id) return null;

  const workItemLink = parentIssue
    ? generateWorkItemLink({
        workspaceSlug,
        projectId: parentIssue.project_id,
        issueId: parentIssue.id,
        projectIdentifier,
        sequenceId: parentIssue.sequence_id,
      })
    : undefined;

  return (
    <>
      <div className="mb-5 flex w-min items-center gap-3 rounded-md border border-strong bg-layer-1 px-2.5 py-1 text-11 whitespace-nowrap">
        {parentIssue && workItemLink && (
          <ControlLink
            href={workItemLink}
            onClick={(event) => handleRedirection(workspaceSlug, parentIssue, isMobile, undefined, event.currentTarget)}
          >
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-2.5">
                <span className="block h-2 w-2 rounded-full" style={{ backgroundColor: stateColor }} />
                {parentIssue.project_id && (
                  <IssueIdentifier
                    projectId={parentIssue.project_id}
                    issueId={parentIssue.id}
                    size="xs"
                    variant="secondary"
                  />
                )}
              </div>
              <span className="truncate text-primary">{(parentIssue?.name ?? "").substring(0, 50)}</span>
            </div>
          </ControlLink>
        )}

        {/* The menu is the relation's, not the parent's shown beside it: it stays, open, when a read of the parent fails
            and takes that away, with the retry in it. Another parent has another menu. */}
        <CustomMenu key={issue.parent_id} ellipsis ariaLabel={t("issue.sibling.label")} optionsClassName="p-1.5">
          <div className="border-b border-strong text-11 font-medium text-secondary">{t("issue.sibling.label")}</div>

          <IssueParentSiblings workspaceSlug={workspaceSlug} currentIssue={issue} parentId={issue.parent_id} />

          {!disabled && parentIssue && (
            <CustomMenu.MenuItem
              onClick={() =>
                issueOperations.update(workspaceSlug, projectId, issueId, { parent_id: null }).catch(() => undefined)
              }
              className="flex items-center gap-2 py-2 text-danger-primary"
            >
              <MinusCircle className="h-4 w-4" />
              <span>{t("issue.remove.parent.label")}</span>
            </CustomMenu.MenuItem>
          )}
        </CustomMenu>
      </div>
    </>
  );
});
