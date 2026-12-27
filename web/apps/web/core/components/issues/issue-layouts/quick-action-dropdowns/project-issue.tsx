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

import { ContextMenu, CustomMenu } from "@nerve/ui";
import { cn } from "@nerve/utils";
// hooks
import { useProject } from "@/hooks/store/use-project";
import { useProjectState } from "@/hooks/store/use-project-state";
import { useUserPermissions } from "@/hooks/store/user";
// helper
import { useArchiveRequest, useDeleteRequest, useWorkItemDialogRequest } from "../command-host";
import type { IQuickActionProps } from "../list/list-view-types";
import { useRowMoves } from "../row-move";
import type { MenuItemFactoryProps } from "./helper";
import { useProjectIssueMenuItems } from "./helper";

/**
 * A row's quick actions, as the project's page has them; a cycle's or a module's page adds the removal of the work item
 * from its cycle or module (planning-page-issue.tsx). The layout's command host holds the dialogs, whose writes are the
 * page's (a cycle's or a module's page's copy joins its cycle or module, re-66 L4, P6b spec 2.7), as it does the
 * confirmations: the row may leave the page with what the read of the work item, which a dialog starts, says of it.
 */
export const ProjectIssueQuickActions = observer(function ProjectIssueQuickActions(
  props: IQuickActionProps & {
    /** The removal of the work item from the page's cycle or module, by its domain's label; offered while given. */
    removeFromView?: MenuItemFactoryProps["removeFromView"];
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
  const isArchivingAllowed = !!handleArchive && isEditingAllowed;
  const isInArchivableGroup = !!stateDetails && ARCHIVABLE_STATE_GROUPS.includes(stateDetails?.group);
  const isDeletingAllowed = !readOnly && canDeleteIssue(workspaceSlug, issue);

  // Menu items and modals using helper
  const menuItemProps: MenuItemFactoryProps = {
    issue,
    workspaceSlug,
    projectIdentifier,
    isEditingAllowed,
    isArchivingAllowed,
    isDeletingAllowed,
    isInArchivableGroup,
    openDialog: (kind) => {
      if (!requestDialog) throw new Error("Project issue actions require an IssueListCommandHost");
      requestDialog(kind, issue);
    },
    moves: isEditingAllowed ? moves : undefined,
    removeFromView,
    setDeleteIssueModal: () => {
      if (!requestDelete) throw new Error("Project issue actions require an IssueListCommandHost");
      requestDelete(issue, handleDelete);
    },
    setArchiveIssueModal: () => {
      if (handleArchive) {
        if (!requestArchive) throw new Error("Project issue actions require an IssueListCommandHost");
        requestArchive(issue, handleArchive);
      }
    },
  };

  const MENU_ITEMS = useProjectIssueMenuItems(menuItemProps);

  const CONTEXT_MENU_ITEMS = MENU_ITEMS.map(function CONTEXT_MENU_ITEMS(item) {
    return {
      ...item,

      onClick: () => {
        item.action();
      },
    };
  });

  return (
    <>
      <ContextMenu parentRef={parentRef} items={CONTEXT_MENU_ITEMS} />
      <CustomMenu
        ellipsis
        placement={placements}
        customButton={customActionButton}
        portalElement={portalElement}
        ariaLabel={`${t("common.options")}: ${issue.name}`}
        menuItemsClassName="z-20"
        maxHeight="2xl"
        closeOnSelect
      >
        {MENU_ITEMS.map((item) => {
          if (item.shouldRender === false) return null;

          // Render regular menu item
          return (
            <CustomMenu.MenuItem
              key={item.key}
              onClick={() => {
                item.action();
              }}
              className={cn(
                "flex items-center gap-2",
                {
                  "text-placeholder": item.disabled,
                },
                item.className
              )}
              disabled={item.disabled}
            >
              {item.icon && <item.icon className={cn("h-3 w-3", item.iconClassName)} />}
              <div>
                <h5>{item.title}</h5>
                {item.description && (
                  <p
                    className={cn("whitespace-pre-line text-tertiary", {
                      "text-placeholder": item.disabled,
                    })}
                  >
                    {item.description}
                  </p>
                )}
              </div>
            </CustomMenu.MenuItem>
          );
        })}
      </CustomMenu>
    </>
  );
});
