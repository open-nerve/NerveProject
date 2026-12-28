/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// components
// components
import { ReadGate } from "@/components/common/read-gate";
// hooks
import { useProjectState } from "@/hooks/store/use-project-state";
import { useUserPermissions } from "@/hooks/store/user";
import { useShellReads } from "@/hooks/use-shell-reads";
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
  const { can } = useUserPermissions();
  const reads = useShellReads();
  // derived values
  const groupedStates = getGroupedProjectStates(projectId);
  const isEditable = can("state.update", workspaceSlug, projectId);

  return (
    <ReadGate reads={[reads.states]} held={groupedStates} loader={<ProjectStateLoader />}>
      {(held) => <GroupList projectId={projectId} groupedStates={held} isEditable={isEditable} />}
    </ReadGate>
  );
});
