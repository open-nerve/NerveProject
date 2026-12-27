/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Fragment } from "react";
import { Outlet } from "react-router";
// components
import { ProjectTabsRow } from "@/components/navigation/project-tabs-row";
import { ProjectVisit } from "@/components/recent-visits/project-visit";
// layouts
import { ProjectAuthWrapper } from "@/layouts/auth-layout/project-wrapper";
// local imports
import type { Route } from "./+types/layout";

export default function ProjectLayout({ params }: Route.ComponentProps) {
  // router
  const { workspaceSlug, projectId } = params;

  // keyed by the route's project (v0 design 7.7, state keyed by id): a switch to another project, by a Back or Forward
  // too, mounts its header and its page afresh, so no dialog or state opened in one project (the header's leaving
  // among them, outside the project's wrapper) carries into the other
  return (
    <Fragment key={projectId}>
      <ProjectTabsRow workspaceSlug={workspaceSlug} projectId={projectId} />
      <ProjectAuthWrapper projectId={projectId}>
        <ProjectVisit projectId={projectId} />
        <Outlet />
      </ProjectAuthWrapper>
    </Fragment>
  );
}
