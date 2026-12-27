/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { TProfileViews } from "@nerve/types";
import { observer } from "mobx-react";
import { useParams } from "react-router";
// hooks
import { useUserPermissions } from "@/hooks/store/user";
// local imports
import { ProjectIssueQuickActions } from "../../quick-action-dropdowns";
import { BaseListRoot } from "../base-list-root";

export const ProfileIssuesListLayout = observer(function ProfileIssuesListLayout({
  viewId,
}: {
  viewId: TProfileViews;
}) {
  // router
  const { workspaceSlug } = useParams();
  // store
  const { can } = useUserPermissions();

  const canEditPropertiesBasedOnProject = (projectId: string) => can("issue.update", workspaceSlug, projectId);

  return (
    <BaseListRoot
      QuickActions={ProjectIssueQuickActions}
      canEditPropertiesBasedOnProject={canEditPropertiesBasedOnProject}
      viewId={viewId}
    />
  );
});
