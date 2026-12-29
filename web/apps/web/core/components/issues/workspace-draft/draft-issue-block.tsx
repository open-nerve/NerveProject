/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useRef, useState } from "react";
import { rowInput } from "@/lib/draft-input";
import { useTranslation } from "@nerve/i18n";
import { observer } from "mobx-react";
// nerve utils
import { Tooltip } from "@makeplane/propel/components/tooltip";

import { ContextMenu, Row } from "@nerve/ui";
import { cn } from "@nerve/utils";
// components
import { useMenuItems } from "@/components/common/menu-commands";
// hooks
import { useAppTheme } from "@/hooks/store/use-app-theme";
import { useProject } from "@/hooks/store/use-project";
import { useWorkspaceDraftIssues } from "@/hooks/store/workspace-draft";
import { copyName } from "@/lib/copy-name";
// local imports
import { IdentifierText } from "../issue-detail/identifier-text";
import type { IssueModalMode } from "../issue-modal/mode";
import { DeleteDraftModal } from "./delete-modal";
import { DraftIssueProperties } from "./draft-issue-properties";
import { WorkspaceDraftIssueQuickActions } from "./quick-action";

/** What a row opens: its draft's form, or a copy's of it, each of the draft as it is then. */
export type DraftDialog = Extract<IssueModalMode, { kind: "draft-edit" | "draft-copy" }>;

type Props = {
  workspaceSlug: string;
  issueId: string;
  /** Opens a dialog, which is the list's: the row may go under it. */
  openDialog: (dialog: DraftDialog) => void;
};

export const DraftIssueBlock = observer(function DraftIssueBlock(props: Props) {
  // props
  const { workspaceSlug, issueId, openDialog } = props;
  const { t } = useTranslation();
  // states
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
  const openForm =
    issue && ((offersPublish: boolean) => openDialog({ kind: "draft-edit", draft: issue, offersPublish }));
  const MENU_ITEMS = useMenuItems({
    edit: openForm && (() => openForm(false)),
    "make-a-copy":
      issue &&
      (() =>
        openDialog({
          kind: "draft-copy",
          seed: { ...issue.payload, name: copyName(issue.payload.name ?? "", t) },
          projectId: issue.project_id,
        })),
    "move-to-issues": openForm && (() => openForm(true)),
    delete: () => setDeleteIssueModal(true),
  });
  if (!issue) return null;

  const name = issue.payload.name || t("workspace_draft_issues.untitled");

  return (
    <>
      <ContextMenu parentRef={issueRef} items={MENU_ITEMS} />
      <DeleteDraftModal
        data={issue}
        workspaceSlug={workspaceSlug}
        isOpen={deleteIssueModal}
        handleClose={() => setDeleteIssueModal(false)}
        onSubmit={async () => deleteIssue(workspaceSlug, issueId)}
      />
      <div
        data-issue-id={issue.id}
        className="relative w-full cursor-pointer border-b border-b-subtle-1"
        onDoubleClick={(event) => {
          if (event.target instanceof Element && event.target.closest("button, [data-draft-properties]")) return;
          openForm?.(false);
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
                await updateIssue(workspaceSlug, issueId, rowInput(issue, change));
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
