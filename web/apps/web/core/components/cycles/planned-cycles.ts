/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Cycle } from "@nerve/api-client";
// components
import type { PlannedDomain } from "@/components/planning/planned";
// hooks
import { useCycles } from "@/hooks/store/use-cycles";
// local imports
import { useCyclesPage } from "./cycles-page";

/** A project's cycles as their archive, restore and deletion take them: one that has ended is archived, never changed. */
export const CYCLES: PlannedDomain<Cycle> = {
  path: "cycles",
  shown: { param: "cycleId", peek: "peekCycle" },
  useChanges: useCycles,
  usePage: useCyclesPage,
  rights: ({ canWriteCycles, canDeleteCycle }) => ({ canWrite: canWriteCycles, canDelete: canDeleteCycle }),
  allows: ({ status }) => ({ change: status !== "completed", archive: status === "completed" }),
  says: {
    archive: {
      title: "project_cycles.archive.title",
      body: "project_cycles.archive.body",
      notYet: "project_cycles.archive.only_completed",
      made: {
        title: "project_cycles.action.archive.success.title",
        message: "project_cycles.action.archive.success.description",
      },
    },
    restore: {
      made: {
        title: "project_cycles.action.restore.success.title",
        message: "project_cycles.action.restore.success.description",
      },
    },
    delete: {
      title: "project_cycles.delete.title",
      body: "project_cycles.delete.body",
      made: {
        title: "project_cycles.action.delete.success.title",
        message: "project_cycles.action.delete.success.description",
      },
    },
  },
};
