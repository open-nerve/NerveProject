/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Fragment, useEffect } from "react";
import { observer } from "mobx-react";
import { Outlet } from "react-router";
// components
import { PROFILE_TABS } from "@nerve/constants";
import { useTranslation } from "@nerve/i18n";
import { AppHeader } from "@/components/core/app-header";
import { PageScrollArea } from "@/components/common/page-scroll-area";
import { PageWithPanel } from "@/components/common/page-with-panel";
import { ProfileSidebar } from "@/components/profile/sidebar";
import { useProfileMember } from "@/components/profile/use-profile-member";
// hooks
import { useAppTheme } from "@/hooks/store/use-app-theme";
import { useUserPermissions } from "@/hooks/store/user";
import { useRouteWorkspace } from "@/hooks/use-route-workspace";
import { parseProfileView } from "@/lib/profile-view";
// local components
import type { Route } from "./+types/layout";
import { UserProfileHeader } from "./header";
import { ProfileIssuesMobileHeader } from "./mobile-header";
import { ProfileNavbar } from "./navbar";

function UseProfileLayout({ params }: Pick<Route.ComponentProps, "params">) {
  // router
  const { workspaceSlug, userId, profileViewId } = params;
  // store hooks
  const { can } = useUserPermissions();
  const { t } = useTranslation();
  // derived values
  const isAuthorized = can("member_issue.list", workspaceSlug);

  const { isWindowNarrow, isNarrowPanelOpen, toggleNarrowPanel } = useAppTheme();
  const { member } = useProfileMember(useRouteWorkspace(), userId);
  // the card that lies over a page on a narrow window goes with that page
  useEffect(() => () => toggleNarrowPanel(false), [toggleNarrowPanel, userId, profileViewId]);

  // derived values
  const currentTab = PROFILE_TABS.find((tab) => tab.route === profileViewId);
  const showIssues = !!isAuthorized && parseProfileView(profileViewId) !== undefined;

  return (
    <Fragment key={JSON.stringify([workspaceSlug, userId, profileViewId])}>
      {/* Passing the current tab from the route value as we need the header as top most component. */}
      <div className="flex h-full w-full flex-col overflow-hidden md:flex-row">
        <div className="flex h-full w-full flex-col overflow-hidden">
          <AppHeader
            header={<UserProfileHeader currentTab={currentTab} showProfileIssuesFilter={showIssues} />}
            mobileHeader={showIssues && <ProfileIssuesMobileHeader />}
          />
          <PageWithPanel
            label={member?.display_name}
            close={() => toggleNarrowPanel(false)}
            className="vertical-scrollbar absolute right-0 z-13 scrollbar-md h-full w-full max-w-[300px] overflow-y-auto border-l border-subtle bg-surface-1 shadow-raised-200"
            panel={isNarrowPanelOpen && <ProfileSidebar />}
          >
            <PageScrollArea>
              <div className="flex h-full w-full flex-row md:flex-col md:overflow-hidden">
                <div className="flex w-full flex-col md:h-full md:overflow-hidden">
                  <ProfileNavbar isAuthorized={!!isAuthorized} />
                  {isAuthorized ? (
                    <div className="h-full w-full overflow-hidden">
                      <Outlet />
                    </div>
                  ) : (
                    <div className="grid h-full w-full place-items-center text-secondary">
                      {t("you_do_not_have_the_permission_to_access_this_page")}
                    </div>
                  )}
                </div>
              </div>
            </PageScrollArea>
          </PageWithPanel>
        </div>
        {!isWindowNarrow && (
          <div className="vertical-scrollbar scrollbar-md h-full w-[300px] shrink-0 overflow-y-auto border-l border-subtle bg-surface-1 shadow-raised-200">
            <ProfileSidebar />
          </div>
        )}
      </div>
    </Fragment>
  );
}

export default observer(UseProfileLayout);
