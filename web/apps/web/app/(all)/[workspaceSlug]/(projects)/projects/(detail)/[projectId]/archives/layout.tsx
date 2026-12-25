/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Outlet } from "react-router";
// layouts
import { ProjectAuthWrapper } from "@/layouts/auth-layout/project-wrapper";
// local imports
import type { Route } from "./+types/layout";

/**
 * A project's archives (its work items, one of them, its cycles, its modules): a page of the project as any other to
 * its wrapper, which reads what they all read and says why they do not show. They are beside the project's layout, not
 * under it: it records the caller's visit, which an archive does not (M7/P7 spec R11), and draws the project's tabs,
 * which list none. Keyed by the route's project, as that layout is: a Back or a Forward to another project's archives
 * mounts them afresh.
 */
export default function ProjectArchivesLayout({ params }: Route.ComponentProps) {
  return (
    <ProjectAuthWrapper key={params.projectId} projectId={params.projectId}>
      <Outlet />
    </ProjectAuthWrapper>
  );
}
