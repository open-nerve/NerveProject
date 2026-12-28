/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Command } from "cmdk";
import { observer } from "mobx-react";
// nerve types
import type { Issue } from "@nerve/api-client";
// components
import { PowerKDirectoryRead } from "@/components/power-k/menus/directory-read";
// hooks
import { useProjectState } from "@/hooks/store/use-project-state";
// local imports
import { PowerKProjectStatesMenuItems } from "./state-menu-item";

type Props = {
  handleSelect: (stateId: string) => void;
  workItem: Issue;
};

export const PowerKProjectStatesMenu = observer(function PowerKProjectStatesMenu(props: Props) {
  const { workItem } = props;
  // store hooks
  const { fetchProjectStates, getProjectStateIds, getStateById } = useProjectState();
  // derived values
  const projectStateIds = getProjectStateIds(workItem.project_id);
  const projectStates = projectStateIds ? projectStateIds.map((stateId) => getStateById(stateId)) : undefined;
  const filteredProjectStates = projectStates ? projectStates.filter((state) => !!state) : undefined;

  if (!filteredProjectStates)
    return (
      <PowerKDirectoryRead directory="PROJECT_STATES" projectId={workItem.project_id} fetch={fetchProjectStates} />
    );

  return (
    <Command.Group>
      <PowerKProjectStatesMenuItems
        {...props}
        selectedStateId={workItem.state_id ?? undefined}
        states={filteredProjectStates}
      />
    </Command.Group>
  );
});
