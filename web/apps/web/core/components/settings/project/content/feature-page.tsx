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

/**
 * The features a project turns on and off, each by its page of the project's settings: the field that says so, and the
 * page's texts. Their keys are written whole, for tools/i18n-keys.mjs checks a whole key, but a template by its start.
 */
const FEATURES = {
  cycles: {
    field: "cycle_view",
    i18n_title: "project_settings.features.cycles.title",
    i18n_short_title: "project_settings.features.cycles.short_title",
    i18n_description: "project_settings.features.cycles.description",
    i18n_toggle_title: "project_settings.features.cycles.toggle_title",
    i18n_toggle_description: "project_settings.features.cycles.toggle_description",
  },
  modules: {
    field: "module_view",
    i18n_title: "project_settings.features.modules.title",
    i18n_short_title: "project_settings.features.modules.short_title",
    i18n_description: "project_settings.features.modules.description",
    i18n_toggle_title: "project_settings.features.modules.toggle_title",
    i18n_toggle_description: "project_settings.features.modules.toggle_description",
  },
  views: {
    field: "issue_views_view",
    i18n_title: "project_settings.features.views.title",
    i18n_short_title: "project_settings.features.views.short_title",
    i18n_description: "project_settings.features.views.description",
    i18n_toggle_title: "project_settings.features.views.toggle_title",
    i18n_toggle_description: "project_settings.features.views.toggle_description",
  },
  intake: {
    field: "intake_view",
    i18n_title: "project_settings.features.intake.title",
    i18n_short_title: "project_settings.features.intake.short_title",
    i18n_description: "project_settings.features.intake.description",
    i18n_toggle_title: "project_settings.features.intake.toggle_title",
    i18n_toggle_description: "project_settings.features.intake.toggle_description",
  },
} as const;

type Props = {
  feature: keyof typeof FEATURES;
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
  const settings = FEATURES[feature];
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
      <PageHead title={project?.name ? `${project.name} - ${t(settings.i18n_short_title)}` : undefined} />
      <section className="w-full">
        <SettingsHeading title={t(settings.i18n_title)} description={t(settings.i18n_description)} />
        <div className="mt-7">
          <ProjectSettingsFeatureControlItem
            title={t(settings.i18n_toggle_title)}
            description={t(settings.i18n_toggle_description)}
            featureProperty={settings.field}
            projectId={projectId}
            value={!!project?.[settings.field]}
            workspaceSlug={workspaceSlug}
          />
        </div>
      </section>
    </SettingsContentWrapper>
  );
});
