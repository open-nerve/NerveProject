/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { Outlet, useMatch } from "react-router";
import { OutOfReach } from "@/components/common/out-of-reach";
import { PageMain } from "@/components/common/page-main";
import { RegionErrorBoundary } from "@/components/common/region-error-boundary";
import { ProjectsAppPowerKProvider } from "@/components/power-k/projects-app-provider";
// hooks
import { useAppTheme } from "@/hooks/store/use-app-theme";
// local imports
import { ProjectAppSidebar } from "./_sidebar";

function WorkspaceLayout() {
  // the inbox shows its own list in the sidebar's place
  const hasSidebar = useMatch("/:workspaceSlug/notifications") === null;
  // The page the sidebar lies over is no one's to reach until that closes; the top bar stays, whose search and menus
  // open over the sidebar.
  const isCovered = useAppTheme().isSidebarOverPage && hasSidebar;

  return (
    <>
      <RegionErrorBoundary>
        <ProjectsAppPowerKProvider hasSidebar={hasSidebar} />
      </RegionErrorBoundary>
      <div className="relative flex h-full w-full flex-col overflow-hidden rounded-lg border border-subtle">
        <OutOfReach when={isCovered}>
          <div id="full-screen-portal" className="absolute inset-0 w-full" />
        </OutOfReach>
        <div className="relative flex size-full overflow-hidden">
          {hasSidebar && <ProjectAppSidebar />}
          <OutOfReach when={isCovered}>
            <PageMain className="relative flex h-full w-full flex-col overflow-hidden bg-surface-1">
              <RegionErrorBoundary>
                <Outlet />
              </RegionErrorBoundary>
            </PageMain>
          </OutOfReach>
        </div>
      </div>
    </>
  );
}

export default observer(WorkspaceLayout);
