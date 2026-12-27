/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Cycle } from "@nerve/api-client";
import { plannedPages, standInPlanned } from "@/components/planning/fake-planned-pages";
import { useCycles } from "@/hooks/store/use-cycles";
import { CycleActionsHost } from "./actions-host";
import { CycleQuickActions } from "./quick-actions";

// The pages of a project's cycles as a cycle's quick actions are on them (P5a spec 2.5), for their tests
// (fake-planned-pages.tsx), each the page of its CycleActionsHost. The cycles are a stand-in store's (standInCycles), which
// a test file gives the pages by mocking @/hooks/store/use-cycles with it.

/** A stand-in for the cycle store over cycles (standInPlanned). */
export function standInCycles(cycles: Cycle[]) {
  const { byId, ids, changes } = standInPlanned(cycles);
  return {
    getCycleById: byId,
    getProjectCycleIds: () => ids(false),
    getArchivedCycleIds: () => ids(true),
    ...changes,
  };
}

/** The pages of the project's cycles, at path. */
export const CyclePages = plannedPages({
  path: "cycles",
  param: "cycleId",
  useStore: () => {
    const { getCycleById, getProjectCycleIds, getArchivedCycleIds } = useCycles();
    return {
      byId: getCycleById,
      ids: (archived) => (archived ? getArchivedCycleIds("") : getProjectCycleIds("")) ?? [],
    };
  },
  Host: CycleActionsHost,
  QuickActions: ({ id, ...props }) => <CycleQuickActions {...props} cycleId={id} />,
});
