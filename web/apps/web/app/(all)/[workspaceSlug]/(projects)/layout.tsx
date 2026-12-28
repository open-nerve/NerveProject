/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { Outlet, useMatch } from "react-router";
import { PageMain } from "@/components/common/page-main";
import { RegionErrorBoundary } from "@/components/common/region-error-boundary";
import { ProjectsAppPowerKProvider } from "@/components/power-k/projects-app-provider";
// local imports
import { ProjectAppSidebar } from "./_sidebar";

function WorkspaceLayout() {
  // the inbox shows its own list in the sidebar's place
  const hasSidebar = useMatch("/:workspaceSlug/notifications") === null;

  return (
    <>
      <RegionErrorBoundary>
        <ProjectsAppPowerKProvider hasSidebar={hasSidebar} />
      </RegionErrorBoundary>
      <div className="relative flex h-full w-full flex-col overflow-hidden rounded-lg border border-subtle">
        <div id="full-screen-portal" className="absolute inset-0 w-full" />
        <div className="relative flex size-full overflow-hidden">
          {hasSidebar && <ProjectAppSidebar />}
          <PageMain className="relative flex h-full w-full flex-col overflow-hidden bg-surface-1">
            <RegionErrorBoundary>
              <Outlet />
            </RegionErrorBoundary>
          </PageMain>
        </div>
      </div>
    </>
  );
}

export default observer(WorkspaceLayout);
