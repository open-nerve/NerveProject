/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Outlet } from "react-router";
// components
import { AppHeader } from "@/components/core/app-header";
import { PageScrollArea } from "@/components/common/page-scroll-area";
import { ProjectArchivesHeader } from "../../header";
import type { Route } from "./+types/layout";

export default function ProjectArchiveIssuesLayout({ params }: Route.ComponentProps) {
  return (
    <>
      <AppHeader
        header={
          <ProjectArchivesHeader workspaceSlug={params.workspaceSlug} projectId={params.projectId} activeTab="issues" />
        }
      />
      <PageScrollArea>
        <Outlet />
      </PageScrollArea>
    </>
  );
}
