/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useTranslation } from "@nerve/i18n";
// components
import PageNotFound from "@/app/not-found";
import { PageHead } from "@/components/core/page-title";
import { ProfileIssuesPage } from "@/components/profile/profile-issues";
import { parseProfileView } from "@/lib/profile-view";
import type { Route } from "./+types/page";

function ProfileIssuesTypePage({ params }: Pick<Route.ComponentProps, "params">) {
  const { t } = useTranslation();
  const profileViewId = parseProfileView(params.profileViewId);
  if (!profileViewId) return <PageNotFound />;

  return (
    <>
      <PageHead title={`${t("profile.label")} - ${t(`profile.tabs.${profileViewId}`)}`} />
      <ProfileIssuesPage type={profileViewId} />
    </>
  );
}

export default ProfileIssuesTypePage;
