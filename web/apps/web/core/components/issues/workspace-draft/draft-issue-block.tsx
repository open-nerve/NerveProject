/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import React, { useRef, useState } from "react";
import type { Draft } from "@nerve/api-client";
import { draftInput } from "@/services/issue/draft-input";
import { draftPayloadFields } from "../issue-modal/draft-form";
import { useTranslation } from "@nerve/i18n";
import { observer } from "mobx-react";
import { SquareStackIcon } from "lucide-react";
import { CopyOutline, DeleteOutline, EditOutline } from "@makeplane/propel/icons";
// nerve utils
import { Tooltip } from "@makeplane/propel/components/tooltip";

import { EIssuesStoreType } from "@nerve/types";
import type { TContextMenuItem } from "@nerve/ui";
import { ContextMenu, Row } from "@nerve/ui";
import { cn } from "@nerve/utils";
// hooks
import { useAppTheme } from "@/hooks/store/use-app-theme";
import { useProject } from "@/hooks/store/use-project";
import { useWorkspaceDraftIssues } from "@/hooks/store/workspace-draft";
// local imports
import { IdentifierText } from "../issue-detail/identifier-text";
import { CreateUpdateIssueModal } from "../issue-modal/modal";
import { WorkspaceDraftIssueDeleteIssueModal } from "./delete-modal";
import { DraftIssueProperties } from "./draft-issue-properties";
import { WorkspaceDraftIssueQuickActions } from "./quick-action";

type Props = {
  workspaceSlug: string;
  issueId: string;
};

export const DraftIssueBlock = observer(function DraftIssueBlock(props: Props) {
  // props
  const { workspaceSlug, issueId } = props;
  const { t } = useTranslation();
  // states
  const [moveToIssue, setMoveToIssue] = useState(false);
  const [createUpdateIssueModal, setCreateUpdateIssueModal] = useState(false);
  const [issueToEdit, setIssueToEdit] = useState<Draft | undefined>(undefined);
  const [deleteIssueModal, setDeleteIssueModal] = useState(false);
  // hooks
  const { getIssueById, updateIssue, deleteIssue } = useWorkspaceDraftIssues();
  const { sidebarCollapsed: isSidebarCollapsed } = useAppTheme();
  const { getProjectIdentifierById } = useProject();
  // ref
  const issueRef = useRef<HTMLDivElement | null>(null);
  // derived values
  const issue = getIssueById(issueId, workspaceSlug);
  const projectIdentifier = (issue && issue.project_id && getProjectIdentifierById(issue.project_id)) || undefined;
  if (!issue) return null;

  const copyPayload = { ...issue.payload, name: t("common.copy_name", { name: issue.payload.name ?? "" }) };
  const name = issue.payload.name || t("workspace_draft_issues.untitled");

  const MENU_ITEMS: TContextMenuItem[] = [
    {
      key: "edit",
      title: t("edit"),
      icon: EditOutline,
      action: () => {
        setIssueToEdit(issue);
        setCreateUpdateIssueModal(true);
      },
    },
    {
      key: "make-a-copy",
      title: t("make_a_copy"),
      icon: CopyOutline,
      action: () => {
        setCreateUpdateIssueModal(true);
      },
    },
    {
      key: "move-to-issues",
      title: t("move_to_project"),
      icon: SquareStackIcon,
      action: () => {
        setMoveToIssue(true);
        setIssueToEdit(issue);
        setCreateUpdateIssueModal(true);
      },
    },
    {
      key: "delete",
      title: t("delete"),
      icon: DeleteOutline,
      action: () => {
        setDeleteIssueModal(true);
      },
    },
  ];

  return (
    <>
      <ContextMenu parentRef={issueRef} items={MENU_ITEMS} />
      <WorkspaceDraftIssueDeleteIssueModal
        data={issue}
        workspaceSlug={workspaceSlug}
        isOpen={deleteIssueModal}
        handleClose={() => setDeleteIssueModal(false)}
        onSubmit={async () => deleteIssue(workspaceSlug, issueId)}
      />
      <CreateUpdateIssueModal
        isOpen={createUpdateIssueModal}
        onClose={() => {
          setCreateUpdateIssueModal(false);
          setIssueToEdit(undefined);
          setMoveToIssue(false);
        }}
        draft={issueToEdit}
        draftSeed={issueToEdit ? undefined : copyPayload}
        data={issueToEdit ? undefined : { ...draftPayloadFields(copyPayload), project_id: issue.project_id }}
        storeType={EIssuesStoreType.WORKSPACE_DRAFT}
        fetchIssueDetails={false}
        moveToIssue={moveToIssue}
        isDraft
      />
      <div
        id={`issue-${issue.id}`}
        className="relative w-full cursor-pointer border-b border-b-subtle-1"
        onDoubleClick={(event) => {
          if (event.target instanceof Element && event.target.closest("button, [data-draft-properties]")) return;
          setIssueToEdit(issue);
          setCreateUpdateIssueModal(true);
        }}
      >
        <Row
          ref={issueRef}
          className={cn(
            "group/list-block relative flex min-h-11 flex-col gap-3 bg-layer-transparent py-3 text-13 transition-colors hover:bg-layer-transparent-hover",
            {
              "md:flex-row md:items-center": isSidebarCollapsed,
              "lg:flex-row lg:items-center": !isSidebarCollapsed,
            }
          )}
        >
          <div className="flex w-full truncate">
            <div className="flex flex-grow items-center gap-0.5 truncate">
              <div className="flex items-center gap-1">
                <div className="flex-shrink-0">
                  {projectIdentifier && (
                    <div className="flex items-center space-x-2">
                      <IdentifierText
                        identifier={projectIdentifier}
                        enableClickToCopyIdentifier
                        size="xs"
                        variant="tertiary"
                      />
                    </div>
                  )}
                </div>

                {/* sub-issues chevron */}
                <div className="grid size-4 flex-shrink-0 place-items-center" />
              </div>

              <Tooltip label={name} layout="stacked" align="start">
                <p className="w-full cursor-pointer truncate text-13 text-primary">{name}</p>
              </Tooltip>
            </div>

            {/* quick actions */}
            <div
              className={cn("block rounded-sm border border-strong", {
                "md:hidden": isSidebarCollapsed,
                "lg:hidden": !isSidebarCollapsed,
              })}
            >
              <WorkspaceDraftIssueQuickActions MENU_ITEMS={MENU_ITEMS} label={t("common.item_options", { name })} />
            </div>
          </div>

          <div className="flex flex-shrink-0 items-center gap-2">
            <DraftIssueProperties
              className={`relative flex flex-wrap ${isSidebarCollapsed ? "md:flex-shrink-0 md:flex-grow" : "lg:flex-shrink-0 lg:flex-grow"} items-center gap-2 whitespace-nowrap`}
              issue={issue}
              name={name}
              workspaceSlug={workspaceSlug}
              updateIssue={async (change) => {
                await updateIssue(workspaceSlug, issueId, (held) => draftInput(change(held.payload), held.payload));
              }}
            />
            <div
              className={cn("hidden", {
                "md:flex": isSidebarCollapsed,
                "lg:flex": !isSidebarCollapsed,
              })}
            >
              <WorkspaceDraftIssueQuickActions MENU_ITEMS={MENU_ITEMS} label={t("common.item_options", { name })} />
            </div>
          </div>
        </Row>
      </div>
    </>
  );
});
