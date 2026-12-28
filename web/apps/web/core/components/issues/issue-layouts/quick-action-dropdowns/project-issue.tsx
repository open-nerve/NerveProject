/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useTranslation } from "@nerve/i18n";
import { observer } from "mobx-react";
import { useParams } from "react-router";
// nerve imports
import { ARCHIVABLE_STATE_GROUPS } from "@nerve/constants";

// hooks
import { useProject } from "@/hooks/store/use-project";
import { useProjectState } from "@/hooks/store/use-project-state";
import { useUserPermissions } from "@/hooks/store/user";
// components
import { useMenuItems, type MenuOffer } from "@/components/common/menu-commands";
import { QuickActionsMenu } from "@/components/common/quick-actions-menu";
import { useArchiveRequest, useDeleteRequest, useWorkItemDialogRequest } from "../command-host";
import type { IQuickActionProps } from "../list/list-view-types";
import { useRowMoves } from "../row-move";
import { useLinkCommands, type MenuCommands } from "./menu-commands";

/**
 * A row's quick actions, as the project's page has them; a cycle's or a module's page adds the removal of the work item
 * from its cycle or module (planning-page-issue.tsx). The layout's command host holds the dialogs, whose writes are the
 * page's (a cycle's or a module's page's copy joins its cycle or module, re-66 L4, P6b spec 2.7), as it does the
 * confirmations: the row may leave the page with what the read of the work item, which a dialog starts, says of it.
 */
export const ProjectIssueQuickActions = observer(function ProjectIssueQuickActions(
  props: IQuickActionProps & {
    /** The removal of the work item from the page's cycle or module, by its domain's label; offered while given. */
    removeFromView?: MenuOffer;
  }
) {
  const { t } = useTranslation();
  const {
    issue,
    handleDelete,
    handleArchive,
    customActionButton,
    portalElement,
    readOnly = false,
    placements = "bottom-end",
    parentRef,
    removeFromView,
  } = props;
  // router
  const { workspaceSlug } = useParams();
  const requestDelete = useDeleteRequest();
  const requestArchive = useArchiveRequest();
  const requestDialog = useWorkItemDialogRequest();
  const moves = useRowMoves(issue.id);
  // store hooks
  const { canDeleteIssue, canWriteIssue } = useUserPermissions();
  const { getStateById } = useProjectState();
  const { getProjectIdentifierById } = useProject();
  // derived values
  const stateDetails = getStateById(issue.state_id);
  const projectIdentifier = getProjectIdentifierById(issue?.project_id);
  // auth
  const isEditingAllowed = !readOnly && canWriteIssue(workspaceSlug, issue);
  const isInArchivableGroup = !!stateDetails && ARCHIVABLE_STATE_GROUPS.includes(stateDetails?.group);
  const isDeletingAllowed = !readOnly && canDeleteIssue(workspaceSlug, issue);
  const movable = isEditingAllowed && moves;

  const { openInNewTab, copyLink } = useLinkCommands(issue, workspaceSlug, projectIdentifier);
  const openDialog = (kind: "edit" | "copy") => {
    if (!requestDialog) throw new Error("Project issue actions require an IssueListCommandHost");
    requestDialog(kind, issue);
  };
  const items = useMenuItems<MenuCommands["row"]>({
    edit: isEditingAllowed && (() => openDialog("edit")),
    "make-a-copy": isEditingAllowed && (() => openDialog("copy")),
    "open-in-new-tab": openInNewTab,
    "copy-link": copyLink,
    "move-to_top": movable && { run: movable.to_top },
    "move-up": movable && { run: movable.up },
    "move-down": movable && { run: movable.down },
    "move-to_bottom": movable && { run: movable.to_bottom },
    "remove-from-view": removeFromView,
    archive:
      isInArchivableGroup &&
      isEditingAllowed &&
      !!handleArchive &&
      (() => {
        if (!requestArchive) throw new Error("Project issue actions require an IssueListCommandHost");
        requestArchive(issue, handleArchive);
      }),
    delete:
      isDeletingAllowed &&
      (() => {
        if (!requestDelete) throw new Error("Project issue actions require an IssueListCommandHost");
        requestDelete(issue, handleDelete);
      }),
  });

  return (
    <QuickActionsMenu
      items={items}
      label={`${t("common.options")}: ${issue.name}`}
      parentRef={parentRef}
      placement={placements}
      customButton={customActionButton}
      portalElement={portalElement}
      maxHeight="2xl"
    />
  );
});
