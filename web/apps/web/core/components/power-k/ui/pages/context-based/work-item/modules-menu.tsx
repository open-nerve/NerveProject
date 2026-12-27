/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { observer } from "mobx-react";
import type { Issue, Module } from "@nerve/api-client";
// components
import { PowerKModulesMenu } from "@/components/power-k/menus/modules";
import { PowerKPlanningList } from "@/components/power-k/menus/planning-list";
// hooks
import { useModules } from "@/hooks/store/use-modules";
import { usePlanningNames } from "@/hooks/use-planning-names";
// lib
import { moduleOptions } from "@/lib/planning-directory";

type Props = {
  /** The address's workspace, whose role in the work item's project gates the reads. */
  workspaceSlug: string | undefined;
  workItem: Issue;
  /** The module picked: the command adds the work item to it, or takes it out of it if it is in it. */
  handleSelect: (moduleId: string) => void;
};

/**
 * The page of the work item's command that changes its modules (P7c spec 2.5, R6): the options of its module dropdown
 * (moduleOptions: the project's modules not archived, whatever their status, in nerve's order), then the archived
 * modules it is in, captioned, there only to be taken out, as the dropdown lists them (module/base.tsx), named as the
 * planning store has them (usePlanningNames); those it is in ticked as nerve confirmed them (the work item the store
 * holds), never ahead of its answer. The project's modules are read as the page opens (PowerKPlanningList).
 */
export const PowerKWorkItemModulesMenu = observer(function PowerKWorkItemModulesMenu(props: Props) {
  const { workspaceSlug, workItem, handleSelect } = props;
  const projectId = workItem.project_id;
  // store hooks
  const { getProjectModuleIds, getModuleById, fetchModules } = useModules();
  usePlanningNames(workspaceSlug, projectId, "modules", workItem.module_ids);

  // The archived modules it is in, after the options, which never have them: picked, they only take it out.
  const archived = workItem.module_ids
    .map((moduleId) => getModuleById(moduleId))
    .filter((item): item is Module => !!item?.archived_at);
  return (
    <PowerKPlanningList
      domain="modules"
      workspaceSlug={workspaceSlug}
      projectId={projectId}
      fetch={fetchModules}
      items={moduleOptions(getProjectModuleIds(projectId), getModuleById)}
    >
      {(options) => (
        <PowerKModulesMenu
          modules={[...options, ...archived]}
          value={workItem.module_ids}
          onSelect={(item) => handleSelect(item.id)}
        />
      )}
    </PowerKPlanningList>
  );
});
