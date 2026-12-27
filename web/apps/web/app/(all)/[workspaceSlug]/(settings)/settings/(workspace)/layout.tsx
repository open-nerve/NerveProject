/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { Outlet, useLocation } from "react-router";
// components
import { NotAuthorizedView } from "@/components/auth-screens/not-authorized-view";
import { getWorkspaceActivePath, pathnameToAccessKey } from "@/components/settings/helper";
import { RegionErrorBoundary } from "@/components/common/region-error-boundary";
import { SettingsMobileNav } from "@/components/settings/mobile/nav";
// nerve imports
import { WORKSPACE_SETTINGS_ACCESS } from "@nerve/constants";
// components
import { WorkspaceSettingsSidebarRoot } from "@/components/settings/workspace/sidebar";
// hooks
import { useUserPermissions } from "@/hooks/store/user";

import type { Route } from "./+types/layout";

const WorkspaceSettingLayout = observer(function WorkspaceSettingLayout({ params }: Route.ComponentProps) {
  // router
  const { workspaceSlug } = params;
  // store hooks
  const { getWorkspaceRoleByWorkspaceSlug } = useUserPermissions();
  // next hooks
  const { pathname } = useLocation();
  // derived values
  const { accessKey } = pathnameToAccessKey(pathname);
  const userWorkspaceRole = getWorkspaceRoleByWorkspaceSlug(workspaceSlug);

  let isAuthorized: boolean | string = false;
  if (pathname && workspaceSlug && userWorkspaceRole) {
    isAuthorized = WORKSPACE_SETTINGS_ACCESS[accessKey]?.includes(userWorkspaceRole);
  }

  return (
    <>
      <SettingsMobileNav
        hamburgerContent={(className) => <WorkspaceSettingsSidebarRoot className={className} />}
        activePath={getWorkspaceActivePath(pathname) || ""}
      />
      <div className="inset-y-0 flex h-full w-full flex-row">
        {!isAuthorized ? (
          <NotAuthorizedView section="settings" className="h-auto" />
        ) : (
          <div className="relative flex size-full">
            <div className="hidden h-full md:block">
              <RegionErrorBoundary>
                <WorkspaceSettingsSidebarRoot />
              </RegionErrorBoundary>
            </div>
            <RegionErrorBoundary>
              <Outlet />
            </RegionErrorBoundary>
          </div>
        )}
      </div>
    </>
  );
});

export default WorkspaceSettingLayout;
