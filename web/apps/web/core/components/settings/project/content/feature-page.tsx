/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// nerve imports
import { EUserPermissions, EUserPermissionsLevel } from "@nerve/constants";
import { useTranslation } from "@nerve/i18n";
// components
import { NotAuthorizedView } from "@/components/auth-screens/not-authorized-view";
import { PageHead } from "@/components/core/page-title";
import { SettingsBreadcrumbHeader } from "@/components/settings/breadcrumb-header";
import { SettingsContentWrapper } from "@/components/settings/content-wrapper";
import { SettingsHeading } from "@/components/settings/heading";
import { ProjectSettingsFeatureControlItem } from "@/components/settings/project/content/feature-control-item";
// hooks
import { useProject } from "@/hooks/store/use-project";
import { useUserPermissions } from "@/hooks/store/user";

/** The features a project turns on and off, each by its page of the project's settings, and the field that says so. */
const FEATURE_FIELDS = {
  cycles: "cycle_view",
  modules: "module_view",
  views: "issue_views_view",
  intake: "intake_view",
} as const;

type Props = {
  feature: keyof typeof FEATURE_FIELDS;
  projectId: string;
  workspaceSlug: string;
};

export const ProjectFeatureSettingsPage = observer(function ProjectFeatureSettingsPage(props: Props) {
  const { feature, projectId, workspaceSlug } = props;
  // store hooks
  const { allowPermissions } = useUserPermissions();
  const { getProjectById } = useProject();
  const project = getProjectById(projectId);
  // translation
  const { t } = useTranslation();
  // derived values
  const field = FEATURE_FIELDS[feature];
  const canPerformProjectAdminActions = allowPermissions(
    [EUserPermissions.ADMIN],
    EUserPermissionsLevel.PROJECT,
    workspaceSlug,
    projectId
  );

  if (!canPerformProjectAdminActions) {
    return <NotAuthorizedView section="settings" isProjectView className="h-auto" />;
  }

  return (
    <SettingsContentWrapper header={<SettingsBreadcrumbHeader scope="project" tab={`features_${feature}`} />}>
      <PageHead
        title={project?.name ? `${project.name} - ${t(`project_settings.features.${feature}.short_title`)}` : undefined}
      />
      <section className="w-full">
        <SettingsHeading
          title={t(`project_settings.features.${feature}.title`)}
          description={t(`project_settings.features.${feature}.description`)}
        />
        <div className="mt-7">
          <ProjectSettingsFeatureControlItem
            title={t(`project_settings.features.${feature}.toggle_title`)}
            description={t(`project_settings.features.${feature}.toggle_description`)}
            featureProperty={field}
            projectId={projectId}
            value={!!project?.[field]}
            workspaceSlug={workspaceSlug}
          />
        </div>
      </section>
    </SettingsContentWrapper>
  );
});
