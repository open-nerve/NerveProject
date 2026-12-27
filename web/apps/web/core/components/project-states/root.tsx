/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// components
import { EUserPermissionsLevel } from "@nerve/constants";
import { EUserProjectRoles } from "@nerve/types";
// hooks
import { useProjectState } from "@/hooks/store/use-project-state";
import { useUserPermissions } from "@/hooks/store/user";
// local imports
import { GroupList } from "./group-list";
import { ProjectStateLoader } from "./loader";

type TProjectState = {
  workspaceSlug: string;
  projectId: string;
};

export const ProjectStateRoot = observer(function ProjectStateRoot(props: TProjectState) {
  const { workspaceSlug, projectId } = props;
  // hooks
  const { getGroupedProjectStates } = useProjectState();
  const { allowPermissions } = useUserPermissions();
  // derived values
  const groupedStates = getGroupedProjectStates(projectId);
  const isEditable = allowPermissions(
    [EUserProjectRoles.ADMIN],
    EUserPermissionsLevel.PROJECT,
    workspaceSlug,
    projectId
  );

  // Loader
  if (!groupedStates) return <ProjectStateLoader />;

  return <GroupList projectId={projectId} groupedStates={groupedStates} isEditable={isEditable} />;
});
