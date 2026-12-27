/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// nerve imports
import { PROFILE_SETTINGS_TABS } from "@nerve/constants";
import { useTranslation } from "@nerve/i18n";
// components
import PageNotFound from "@/app/not-found";
import { LogoSpinner } from "@/components/common/logo-spinner";
import { RegionErrorBoundary } from "@/components/common/region-error-boundary";
import { PageHead } from "@/components/core/page-title";
import { ProfileSettingsContent } from "@/components/settings/profile/content";
import { ProfileSettingsSidebarRoot } from "@/components/settings/profile/sidebar";
// hooks
import { useUser } from "@/hooks/store/user";
import { useNavigate } from "react-router";
// local imports
import type { Route } from "../+types/layout";

function ProfileSettingsPage(props: Route.ComponentProps) {
  const { profileTabId } = props.params;
  // router
  const navigate = useNavigate();
  // store hooks
  const { data: currentUser } = useUser();
  // translation
  const { t } = useTranslation();
  // derived values
  const activeTab = PROFILE_SETTINGS_TABS.find((tab) => tab === profileTabId);

  if (!activeTab) return <PageNotFound />;

  // the account is not here yet
  if (!currentUser)
    return (
      <div className="grid size-full place-items-center px-4">
        <LogoSpinner />
      </div>
    );

  return (
    <>
      <PageHead title={`${t("profile.label")} - ${t("general_settings")}`} />
      <div className="relative size-full">
        <div className="flex size-full">
          <RegionErrorBoundary>
            <ProfileSettingsSidebarRoot
              activeTab={activeTab}
              className="w-[250px]"
              updateActiveTab={(tab) => navigate(`/settings/profile/${tab}`)}
            />
          </RegionErrorBoundary>
          <RegionErrorBoundary>
            <ProfileSettingsContent activeTab={activeTab} className="mx-auto w-fit max-w-225 grow px-page-x py-20" />
          </RegionErrorBoundary>
        </div>
      </div>
    </>
  );
}

export default observer(ProfileSettingsPage);
