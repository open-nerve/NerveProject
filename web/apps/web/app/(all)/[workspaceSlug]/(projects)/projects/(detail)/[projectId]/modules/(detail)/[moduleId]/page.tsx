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
import { PlanningPageBody } from "@/components/issues/issue-layouts/planning-page-body";
import { PlanningPageLayoutRoot } from "@/components/issues/issue-layouts/roots/planning-page-layout-root";
import { ModuleDetailsSidebar } from "@/components/modules/progress-sidebar/root";
// hooks
import { useModules } from "@/hooks/store/use-modules";
import { usePlanningReads } from "@/hooks/use-planning-reads";
// lib
import { useSessionSWR } from "@/lib/use-session-swr";
import { MODULE_PAGE } from "../chrome";
import type { Route } from "./+types/page";

/**
 * A module's page (P6a spec 2.6, R3, R12; P6b spec 2.7), of the route's project and module: its work items
 * (PlanningPageLayoutRoot, which is the modules' turned-off state while the project's modules are off), and its
 * progress sidebar on their right. It reads the module, its progress and its links for the caller who has a role in
 * the project, a guest too, while the project is not archived, whether the project's modules are turned on or not
 * (usePlanningReads' readable); the sidebar's controls and the header's quick actions offer no change while they are
 * off (canWriteModules). PlanningPageBody says what came of the reads, and waits for nerve's first answer, unless the
 * project's list read already gives the module. An archived module shows as any other, read-only: its work items too
 * (P6b R9).
 */
function ModuleDetailPage({ params }: Route.ComponentProps) {
  const { workspaceSlug, projectId, moduleId } = params;
  // store hooks
  const { getModuleById, fetchModule, fetchProgress, fetchLinks } = useModules();

  const { readable } = usePlanningReads(workspaceSlug, projectId, "modules");
  const read = useSessionSWR(readable ? ["MODULE", moduleId] : null, (id) => fetchModule(id));
  const progress = useSessionSWR(readable ? ["MODULE_PROGRESS", moduleId] : null, (id) => fetchProgress(id));
  const links = useSessionSWR(readable ? ["MODULE_LINKS", moduleId] : null, (id) => fetchLinks(id));
  // the route's project's module alone: one of another project is not found here
  const held = getModuleById(moduleId);

  if (!readable) return null;

  return (
    <PlanningPageBody
      chrome={MODULE_PAGE}
      workspaceSlug={workspaceSlug}
      projectId={projectId}
      entity={held?.project_id === projectId ? held : undefined}
      reads={[read, progress, links]}
      sidebar={(close) => (
        <>
          <PanelClose of="module" onClose={close} />
          <ModuleDetailsSidebar moduleId={moduleId} projectId={projectId} workspaceSlug={workspaceSlug} />
        </>
      )}
    >
      <div className="h-full w-full overflow-hidden">
        <PlanningPageLayoutRoot storeType={EIssuesStoreType.MODULE} />
      </div>
    </PlanningPageBody>
  );
}

export default observer(ModuleDetailPage);
