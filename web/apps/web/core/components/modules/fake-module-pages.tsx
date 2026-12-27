/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Module } from "@nerve/api-client";
import { plannedPages, standInPlanned } from "@/components/planning/fake-planned-pages";
import { useModules } from "@/hooks/store/use-modules";
import { ModuleActionsHost } from "./actions-host";
import { ModuleQuickActions } from "./quick-actions";

// The pages of a project's modules as a module's quick actions are on them (P6a spec 2.6, 2.7), for their tests
// (fake-planned-pages.tsx), each the page of its ModuleActionsHost. The modules are a stand-in store's (standInModules), which
// a test file gives the pages by mocking @/hooks/store/use-modules with it.

/** A stand-in for the module store over modules (standInPlanned). */
export function standInModules(modules: Module[]) {
  const { byId, ids, changes } = standInPlanned(modules);
  return {
    getModuleById: byId,
    getProjectModuleIds: () => ids(false),
    getArchivedModuleIds: () => ids(true),
    ...changes,
  };
}

/** The pages of the project's modules, at path. */
export const ModulePages = plannedPages({
  path: "modules",
  param: "moduleId",
  useStore: () => {
    const { getModuleById, getProjectModuleIds, getArchivedModuleIds } = useModules();
    return {
      byId: getModuleById,
      ids: (archived) => (archived ? getArchivedModuleIds("") : getProjectModuleIds("")) ?? [],
    };
  },
  Host: ModuleActionsHost,
  QuickActions: ({ id, ...props }) => <ModuleQuickActions {...props} moduleId={id} />,
});
