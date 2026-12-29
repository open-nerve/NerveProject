/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Outlet } from "react-router";
// components
import { PageMain } from "@/components/common/page-main";
import { RegionErrorBoundary } from "@/components/common/region-error-boundary";
import { PageScrollArea } from "@/components/common/page-scroll-area";
import { ProjectsAppPowerKProvider } from "@/components/power-k/projects-app-provider";

export default function SettingsLayout() {
  return (
    <>
      <RegionErrorBoundary>
        <ProjectsAppPowerKProvider />
      </RegionErrorBoundary>
      <div className="relative flex size-full overflow-hidden rounded-lg border border-subtle">
        <PageMain className="relative flex size-full flex-col overflow-hidden">
          {/* Content */}
          <PageScrollArea className="w-full bg-surface-1 md:flex">
            <div className="size-full overflow-hidden">
              <RegionErrorBoundary>
                <Outlet />
              </RegionErrorBoundary>
            </div>
          </PageScrollArea>
        </PageMain>
      </div>
    </>
  );
}
