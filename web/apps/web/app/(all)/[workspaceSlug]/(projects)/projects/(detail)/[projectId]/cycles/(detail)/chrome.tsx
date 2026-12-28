/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { CyclesOutline } from "@makeplane/propel/icons";
import { EIssuesStoreType } from "@nerve/types";
import { Breadcrumbs } from "@nerve/ui";
import emptyCycle from "@/app/assets/empty-state/cycle.svg?url";
import { CycleActionsHost } from "@/components/cycles/actions-host";
import { CycleQuickActions } from "@/components/cycles/quick-actions";
import type { PlanningPageChrome } from "@/components/issues/issue-layouts/planning-page-chrome";
import { useCycles } from "@/hooks/store/use-cycles";

/** What is a cycle's page's own of what it shares with a module's. */
export const CYCLE_PAGE: PlanningPageChrome = {
  storeType: EIssuesStoreType.CYCLE,
  domain: "cycles",
  Icon: CyclesOutline,
  switcherIcon: (
    <Breadcrumbs.Icon>
      <CyclesOutline className="size-4 flex-shrink-0 text-tertiary" />
    </Breadcrumbs.Icon>
  ),
  count: "cycle.work_items_count",
  sidebarKey: "cycle_sidebar_collapsed",
  useDirectory: () => {
    const { getCycleById, getProjectCycleIds } = useCycles();
    return { get: getCycleById, listed: getProjectCycleIds };
  },
  QuickActions: ({ entityId, ...menu }) => <CycleQuickActions cycleId={entityId} {...menu} />,
  ActionsHost: CycleActionsHost,
  notFound: {
    code: "planning.cycle_not_found",
    image: emptyCycle,
    title: "project_cycles.not_found.title",
    description: "project_cycles.not_found.description",
    action: "project_cycles.not_found.action",
  },
  sidebar: { width: "21.5rem", className: "w-[21.5rem] px-4" },
};
