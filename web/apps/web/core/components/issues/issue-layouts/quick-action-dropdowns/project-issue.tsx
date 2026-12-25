/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useContext } from "react";
import { useTranslation } from "@nerve/i18n";
import { observer } from "mobx-react";
import { useParams } from "react-router";
// nerve imports
import { ARCHIVABLE_STATE_GROUPS, EUserPermissions, EUserPermissionsLevel } from "@nerve/constants";

import { EIssuesStoreType } from "@nerve/types";
import { ContextMenu, CustomMenu } from "@nerve/ui";
import { cn } from "@nerve/utils";
// hooks
import { useProject } from "@/hooks/store/use-project";
import { useProjectState } from "@/hooks/store/use-project-state";
import { useUserPermissions } from "@/hooks/store/user";
import { IssuesStoreContext } from "@/hooks/use-issue-layout-store";
// helper
import { useArchiveRequest, useDeleteRequest, useWorkItemDialogRequest } from "../command-host";
import type { IQuickActionProps } from "../list/list-view-types";
import type { MenuItemFactoryProps } from "./helper";
import { useProjectIssueMenuItems } from "./helper";

/**
 * A row's quick actions on a page of its project's work items, as the project's page has them; the page names its
 * store type, which the edit and copy dialogs open with (a cycle's or a module's page's copy then joins its cycle or
 * module, re-66 L4, P6b spec 2.7), and may add the removal of the work item from its cycle or module
 * (planning-page-issue.tsx). The layout's command host holds the dialogs, as it does the confirmations: the check of
 * the work item a dialog's read starts takes the row off the page meanwhile.
 */
export const WorkItemQuickActions = observer(function WorkItemQuickActions(
  props: IQuickActionProps & {
    storeType:
      | EIssuesStoreType.PROJECT
      | EIssuesStoreType.CYCLE
      | EIssuesStoreType.MODULE
      | EIssuesStoreType.PROJECT_VIEW;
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
    storeType,
    removeFromView,
  } = props;
  // router
  const { workspaceSlug } = useParams();
  const requestDelete = useDeleteRequest();
  const requestArchive = useArchiveRequest();
  const requestDialog = useWorkItemDialogRequest();
  // store hooks
  const { allowPermissions, canArchiveIssue, canDeleteIssue } = useUserPermissions();
  const { getStateById } = useProjectState();
  const { getProjectIdentifierById } = useProject();
  // derived values
  const stateDetails = getStateById(issue.state_id);
  const projectIdentifier = getProjectIdentifierById(issue?.project_id);
  // auth
  const isEditingAllowed =
    allowPermissions(
      [EUserPermissions.ADMIN, EUserPermissions.MEMBER],
      EUserPermissionsLevel.PROJECT,
      workspaceSlug,
      issue.project_id ?? undefined
    ) && !readOnly;
  const isArchivingAllowed = !!handleArchive && !readOnly && canArchiveIssue(workspaceSlug, issue);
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
      requestDialog(kind, issue, storeType);
    },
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
        maxHeight="lg"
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

/**
 * A row's quick actions on the project's page, and on a project's view's page, whose layouts' store type it reads (P6a
 * spec 2.5, re-96 I3): the edit and copy dialogs then write through the view's page; a person's page's rows keep the
 * project's page's.
 */
export const ProjectIssueQuickActions = observer(function ProjectIssueQuickActions(props: IQuickActionProps) {
  const page = useContext(IssuesStoreContext);
  const storeType = page === EIssuesStoreType.PROJECT_VIEW ? page : EIssuesStoreType.PROJECT;
  return <WorkItemQuickActions {...props} storeType={storeType} />;
});
