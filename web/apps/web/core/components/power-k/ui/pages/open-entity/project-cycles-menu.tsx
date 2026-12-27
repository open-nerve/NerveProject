/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// nerve types
import type { Cycle } from "@nerve/api-client";
// components
import { PowerKCyclesMenu } from "@/components/power-k/menus/cycles";
import { PowerKPlanningList } from "@/components/power-k/menus/planning-list";
import type { TPowerKMenuProps } from "@/components/power-k/utils/page";
// hooks
import { useCycles } from "@/hooks/store/use-cycles";

/** The cycles of the address's project, to open one of (P5a spec 2.7), as nerve orders them (PowerKPlanningList). */
export const PowerKOpenProjectCyclesMenu = observer(function PowerKOpenProjectCyclesMenu(
  props: TPowerKMenuProps<Cycle>
) {
  const { context, handleSelect } = props;
  const { workspaceSlug, projectId } = context.params;
  // store hooks
  const { getProjectCycleIds, getCycleById, fetchCycles } = useCycles();
  const cycles = getProjectCycleIds(projectId)
    ?.map((cycleId) => getCycleById(cycleId))
    .filter((cycle) => cycle !== undefined);

  return (
    <PowerKPlanningList
      domain="cycles"
      workspaceSlug={workspaceSlug}
      projectId={projectId}
      fetch={fetchCycles}
      items={cycles}
    >
      {(listed) => <PowerKCyclesMenu cycles={listed} onSelect={handleSelect} />}
    </PowerKPlanningList>
  );
});
