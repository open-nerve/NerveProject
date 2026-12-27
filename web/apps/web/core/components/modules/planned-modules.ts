/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Module } from "@nerve/api-client";
// components
import type { PlannedDomain } from "@/components/planning/planned";
// hooks
import { useModules } from "@/hooks/store/use-modules";
// local imports
import { useModulesPage } from "./modules-page";

/** A project's modules as their archive, restore and deletion take them: one completed or cancelled is archived. */
export const MODULES: PlannedDomain<Module> = {
  path: "modules",
  shown: { param: "moduleId", peek: "peekModule" },
  useChanges: useModules,
  usePage: useModulesPage,
  rights: ({ canWriteModules, canDeleteModule }) => ({ canWrite: canWriteModules, canDelete: canDeleteModule }),
  allows: ({ status }) => ({ change: true, archive: status === "completed" || status === "cancelled" }),
  says: {
    archive: {
      title: "project_module.archive.title",
      body: "project_module.archive.body",
      notYet: "project_module.archive.only_closed",
      made: {
        title: "project_module.action.archive.success.title",
        message: "project_module.action.archive.success.description",
      },
    },
    restore: {
      made: {
        title: "project_module.action.restore.success.title",
        message: "project_module.action.restore.success.description",
      },
    },
    delete: {
      title: "project_module.delete.title",
      body: "project_module.delete.body",
      made: {
        title: "project_module.action.delete.success.title",
        message: "project_module.action.delete.success.description",
      },
    },
  },
};
