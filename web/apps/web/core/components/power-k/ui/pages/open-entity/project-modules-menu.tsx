/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// nerve types
import type { Module } from "@nerve/api-client";
// components
import { PowerKModulesMenu } from "@/components/power-k/menus/modules";
import { PowerKPlanningList } from "@/components/power-k/menus/planning-list";
import type { TPowerKMenuProps } from "@/components/power-k/utils/page";
// hooks
import { useModules } from "@/hooks/store/use-modules";

/** The modules of the address's project, to open one of (P6a spec 2.3, 2.9), as nerve orders them (PowerKPlanningList). */
export const PowerKOpenProjectModulesMenu = observer(function PowerKOpenProjectModulesMenu(
  props: TPowerKMenuProps<Module>
) {
  const { context, handleSelect } = props;
  const { workspaceSlug, projectId } = context.params;
  // store hooks
  const { getProjectModuleIds, getModuleById, fetchModules } = useModules();
  const modules = getProjectModuleIds(projectId)
    ?.map((moduleId) => getModuleById(moduleId))
    .filter((module) => module !== undefined);

  return (
    <PowerKPlanningList
      domain="modules"
      workspaceSlug={workspaceSlug}
      projectId={projectId}
      fetch={fetchModules}
      items={modules}
    >
      {(listed) => <PowerKModulesMenu modules={listed} onSelect={handleSelect} />}
    </PowerKPlanningList>
  );
});
