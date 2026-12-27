/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import React from "react";
import { observer } from "mobx-react";
// components
import { RegionErrorBoundary } from "@/components/common/region-error-boundary";
import { TopNavigationRoot } from "@/components/navigation/top-navigation-root";

export const WorkspaceContentWrapper = observer(function WorkspaceContentWrapper({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="relative flex size-full flex-col overflow-hidden bg-canvas transition-all duration-300 ease-in-out">
      <RegionErrorBoundary>
        <TopNavigationRoot />
      </RegionErrorBoundary>
      <div className="relative flex size-full overflow-hidden">
        {/* the page under the top bar, which is drawn over what reaches it: the filters' panels keep within this
            (FiltersDropdown) */}
        <div
          id="app-page"
          className="relative flex size-full flex-grow flex-col overflow-hidden pr-2 pb-2 pl-2 transition-all duration-300 ease-in-out"
        >
          {children}
        </div>
      </div>
    </div>
  );
});
