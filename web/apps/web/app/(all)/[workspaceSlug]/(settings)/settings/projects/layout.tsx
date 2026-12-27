/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect } from "react";
import { observer } from "mobx-react";
import { Outlet, useNavigate } from "react-router";
// hooks
import { useProject } from "@/hooks/store/use-project";
import { useRouteWorkspace } from "@/hooks/use-route-workspace";
// types
import type { Route } from "./+types/layout";

function ProjectSettingsLayout({ params }: Route.ComponentProps) {
  const { workspaceSlug, projectId } = params;
  // router
  const navigate = useNavigate();
  // store hooks
  const { joinedProjectIdsOf } = useProject();
  // the first of the caller's projects in the route's workspace, which its settings open on when they name none
  const firstProjectId = joinedProjectIdsOf(useRouteWorkspace()?.id)[0];

  useEffect(() => {
    if (projectId || !firstProjectId) return;
    navigate(`/${workspaceSlug}/settings/projects/${firstProjectId}`, { replace: true });
  }, [firstProjectId, navigate, workspaceSlug, projectId]);

  return <Outlet />;
}

export default observer(ProjectSettingsLayout);
