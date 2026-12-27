/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// nerve imports
import { EUserPermissionsLevel } from "@nerve/constants";
import { EUserPermissions } from "@nerve/types";
import { useTranslation } from "@nerve/i18n";
import { NotAuthorizedView } from "@/components/auth-screens/not-authorized-view";
import { AutoArchiveAutomation } from "@/components/automation/auto-archive-automation";
import { PageHead } from "@/components/core/page-title";
import { SettingsBreadcrumbHeader } from "@/components/settings/breadcrumb-header";
import { SettingsContentWrapper } from "@/components/settings/content-wrapper";
import { SettingsHeading } from "@/components/settings/heading";
// hooks
import { useProject } from "@/hooks/store/use-project";
import { useUserPermissions } from "@/hooks/store/user";
// local imports
import type { Route } from "./+types/page";

function AutomationSettingsPage({ params }: Route.ComponentProps) {
  // router: the route's project, as the store gives it
  const { workspaceSlug, projectId } = params;
  // store hooks
  const { allowPermissions } = useUserPermissions();
  const { getProjectById } = useProject();
  const project = getProjectById(projectId);

  const { t } = useTranslation();

  // derived values
  const canPerformProjectAdminActions = allowPermissions(
    [EUserPermissions.ADMIN],
    EUserPermissionsLevel.PROJECT,
    workspaceSlug,
    projectId
  );
  const pageTitle = project?.name ? `${project.name} - ${t("project_settings.automations.label")}` : undefined;

  if (!canPerformProjectAdminActions) {
    return <NotAuthorizedView section="settings" isProjectView className="h-auto" />;
  }

  return (
    <SettingsContentWrapper header={<SettingsBreadcrumbHeader scope="project" tab="automations" />} hugging>
      <PageHead title={pageTitle} />
      <section className="w-full">
        <SettingsHeading
          title={t("project_settings.automations.heading")}
          description={t("project_settings.automations.description")}
        />
        <div className="mt-6">
          <AutoArchiveAutomation />
        </div>
      </section>
    </SettingsContentWrapper>
  );
}

export default observer(AutomationSettingsPage);
