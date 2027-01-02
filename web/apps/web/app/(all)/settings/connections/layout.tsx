/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { Outlet } from "react-router";
import { PageMain } from "@/components/common/page-main";
import { RegionErrorBoundary } from "@/components/common/region-error-boundary";
import { EPageTypes } from "@/helpers/authentication.helper";
import { AuthenticationWrapper } from "@/layouts/wrappers/authentication-wrapper";

export default function ConnectionsLayout() {
  return (
    <AuthenticationWrapper pageType={EPageTypes.SESSION}>
      <PageMain className="size-full overflow-y-auto bg-surface-1">
        <div className="mx-auto max-w-3xl space-y-5 p-4 text-14 wrap-anywhere text-primary sm:p-8">
          <RegionErrorBoundary>
            <Outlet />
          </RegionErrorBoundary>
        </div>
      </PageMain>
    </AuthenticationWrapper>
  );
}
