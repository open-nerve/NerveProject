/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useTranslation } from "@nerve/i18n";
import { observer } from "mobx-react";
import { useParams } from "react-router";
// components
import { useMenuItems } from "@/components/common/menu-commands";
import { QuickActionsMenu } from "@/components/common/quick-actions-menu";
// hooks
import { useProject } from "@/hooks/store/use-project";
import { useUserPermissions } from "@/hooks/store/user";
// local imports
import type { IQuickActionProps } from "../list/list-view-types";
import { useLinkCommands, type MenuCommands } from "./menu-commands";
import { useDeleteRequest, useRestoreRequest } from "../command-host";

export const ArchivedIssueQuickActions = observer(function ArchivedIssueQuickActions(props: IQuickActionProps) {
  const { t } = useTranslation();
  const {
    issue,
    handleDelete,
    handleRestore,
    customActionButton,
    portalElement,
    placements = "bottom-end",
    parentRef,
  } = props;
  const requestDelete = useDeleteRequest();
  // router
  const { workspaceSlug } = useParams();
  const requestRestore = useRestoreRequest();
  // store hooks
  const { canDeleteIssue, canWriteIssue } = useUserPermissions();
  const { getProjectIdentifierById } = useProject();

  const { openInNewTab, copyLink } = useLinkCommands(issue, workspaceSlug, getProjectIdentifierById(issue.project_id));
  const items = useMenuItems<MenuCommands["archived"]>({
    restore:
      !!handleRestore &&
      !!requestRestore &&
      canWriteIssue(workspaceSlug, issue) &&
      // the host has said what came of it
      (() => void requestRestore(issue, handleRestore).catch(() => undefined)),
    "open-in-new-tab": openInNewTab,
    "copy-link": copyLink,
    delete:
      canDeleteIssue(workspaceSlug, issue) &&
      (() => {
        if (!requestDelete) throw new Error("Archived issue actions require an IssueListCommandHost");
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
    />
  );
});
