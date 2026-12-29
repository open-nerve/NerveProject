/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Outlet } from "react-router";
// components
import { PageMain } from "@/components/common/page-main";
import { RegionErrorBoundary } from "@/components/common/region-error-boundary";
import { ProjectsAppPowerKProvider } from "@/components/power-k/projects-app-provider";
// lib
import { AuthenticationWrapper } from "@/layouts/wrappers/authentication-wrapper";

export default function ProfileSettingsLayout() {
  return (
    <div className="flex size-full flex-col">
      <RegionErrorBoundary>
        <ProjectsAppPowerKProvider />
      </RegionErrorBoundary>
      <AuthenticationWrapper>
        <div className="relative flex size-full overflow-hidden bg-canvas p-2">
          <PageMain className="relative flex size-full flex-col overflow-hidden rounded-lg border border-subtle bg-surface-1">
            <div className="size-full overflow-hidden">
              <RegionErrorBoundary>
                <Outlet />
              </RegionErrorBoundary>
            </div>
          </PageMain>
        </div>
      </AuthenticationWrapper>
    </div>
  );
}
