/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Outlet } from "react-router";
import { PlanningPageFrame } from "@/components/issues/issue-layouts/planning-page-frame";
import { CYCLE_PAGE } from "./chrome";
import type { Route } from "./+types/layout";

export default function ProjectCycleIssuesLayout({ params }: Route.ComponentProps) {
  const { workspaceSlug, projectId, cycleId } = params;
  return (
    <PlanningPageFrame chrome={CYCLE_PAGE} workspaceSlug={workspaceSlug} projectId={projectId} entityId={cycleId}>
      <Outlet />
    </PlanningPageFrame>
  );
}
