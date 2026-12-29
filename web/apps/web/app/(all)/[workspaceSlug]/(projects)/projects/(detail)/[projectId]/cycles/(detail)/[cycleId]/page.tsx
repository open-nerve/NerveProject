/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// nerve imports
import { EIssuesStoreType } from "@nerve/types";
// components
import { PanelClose } from "@/components/common/panel-close";
import { PeekOnEntry } from "@/components/cycles/peek-on-entry";
import { CycleDetailsSidebar } from "@/components/cycles/progress-sidebar/root";
import { TransferIssues } from "@/components/cycles/transfer-issues";
import { PlanningPageBody } from "@/components/issues/issue-layouts/planning-page-body";
import { PlanningPageLayoutRoot } from "@/components/issues/issue-layouts/roots/planning-page-layout-root";
// hooks
import { useCycles } from "@/hooks/store/use-cycles";
import { usePlanningReads } from "@/hooks/use-planning-reads";
// lib
import { useSessionSWR } from "@/lib/use-session-swr";
import { CYCLE_PAGE } from "../chrome";
import type { Route } from "./+types/page";

/**
 * A cycle's page (P5a spec 2.2, 2.5, R11; P5b spec 2.6), of the route's project and cycle: the banner of an ended
 * cycle's transfer (TransferIssues says when it shows), its work items under it (PlanningPageLayoutRoot, which is the
 * cycles' turned-off state while the project's cycles are off), with the preview the way in asked for beside their
 * preview host (PeekOnEntry), and its progress sidebar on their right. It reads the cycle and its progress, and the list
 * of its project that holds its row, whose assignees are its members: the project's archive for an archived cycle, else
 * the project's cycles not archived (the read the project's wrapper makes too while they are on, which the two share,
 * use-project-fetch.ts); a member's reads of a project not archived alone, as the project's own.
 * PlanningPageBody says what came of the reads. An archived cycle shows as any other, read-only: its quick actions and
 * its dates offer no change of it, and its work items none, as an ended cycle's (R5).
 */
function CycleDetailPage({ params }: Route.ComponentProps) {
  const { workspaceSlug, projectId, cycleId } = params;
  // store hooks
  const { getCycleById, fetchCycle, fetchProgress, fetchCycles, fetchArchivedCycles } = useCycles();

  // a member's reads, of a project not archived: nerve's read of the project decided both (ProjectAuthWrapper)
  const { readable } = usePlanningReads(workspaceSlug, projectId, "cycles");
  const read = useSessionSWR(readable ? ["CYCLE", cycleId] : null, (id) => fetchCycle(id));
  const progress = useSessionSWR(readable ? ["CYCLE_PROGRESS", cycleId] : null, (id) => fetchProgress(id));
  // the route's project's cycle alone: one of another project is not found here
  const held = getCycleById(cycleId);
  const cycle = held?.project_id === projectId ? held : undefined;
  // the list of the project that holds the cycle's row, its archive for an archived cycle, once the page has the cycle
  const rowIn =
    !readable || cycle === undefined
      ? undefined
      : cycle.archived_at === null
        ? "PROJECT_CYCLES"
        : "PROJECT_ARCHIVED_CYCLES";
  const list = useSessionSWR(rowIn === "PROJECT_CYCLES" ? [rowIn, projectId] : null, (id) => fetchCycles(id));
  const archive = useSessionSWR(rowIn === "PROJECT_ARCHIVED_CYCLES" ? [rowIn, projectId] : null, (id) =>
    fetchArchivedCycles(id)
  );

  if (!readable) return null;

  return (
    <PlanningPageBody
      chrome={CYCLE_PAGE}
      workspaceSlug={workspaceSlug}
      projectId={projectId}
      entity={cycle}
      reads={[read, progress, list, archive]}
      sidebar={(close) => (
        <>
          <PanelClose of="cycle" onClose={close} />
          <CycleDetailsSidebar cycleId={cycleId} projectId={projectId} workspaceSlug={workspaceSlug} />
        </>
      )}
    >
      <div className="flex h-full w-full flex-col overflow-hidden">
        <TransferIssues cycleId={cycleId} workspaceSlug={workspaceSlug} projectId={projectId} />
        <div className="relative min-h-0 w-full flex-1">
          <PlanningPageLayoutRoot storeType={EIssuesStoreType.CYCLE}>
            <PeekOnEntry workspaceSlug={workspaceSlug} projectId={projectId} />
          </PlanningPageLayoutRoot>
        </div>
      </div>
    </PlanningPageBody>
  );
}

export default observer(CycleDetailPage);
