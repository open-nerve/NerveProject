/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { useNavigate } from "react-router";
import { useTheme } from "next-themes";
// nerve imports
import { EUserPermissions } from "@nerve/constants";
import { useTranslation } from "@nerve/i18n";
import { Button } from "@nerve/propel/button";
// assets
import darkCycles from "@/app/assets/empty-state/disabled-feature/cycles-dark.webp?url";
import lightCycles from "@/app/assets/empty-state/disabled-feature/cycles-light.webp?url";
import darkIntake from "@/app/assets/empty-state/disabled-feature/intake-dark.webp?url";
import lightIntake from "@/app/assets/empty-state/disabled-feature/intake-light.webp?url";
import darkModules from "@/app/assets/empty-state/disabled-feature/modules-dark.webp?url";
import lightModules from "@/app/assets/empty-state/disabled-feature/modules-light.webp?url";
import darkViews from "@/app/assets/empty-state/disabled-feature/views-dark.webp?url";
import lightViews from "@/app/assets/empty-state/disabled-feature/views-light.webp?url";
// hooks
import { useUserPermissions } from "@/hooks/store/user";

/** What says each feature turned off: its texts, and its picture in each theme. */
const TURNED_OFF = {
  cycles: {
    title: "disabled_project.empty_state.cycle.title",
    description: "disabled_project.empty_state.cycle.description",
    action: "disabled_project.empty_state.cycle.primary_button.text",
    light: lightCycles,
    dark: darkCycles,
  },
  modules: {
    title: "disabled_project.empty_state.module.title",
    description: "disabled_project.empty_state.module.description",
    action: "disabled_project.empty_state.module.primary_button.text",
    light: lightModules,
    dark: darkModules,
  },
  views: {
    title: "disabled_project.empty_state.view.title",
    description: "disabled_project.empty_state.view.description",
    action: "disabled_project.empty_state.view.primary_button.text",
    light: lightViews,
    dark: darkViews,
  },
  intake: {
    title: "disabled_project.empty_state.intake.title",
    description: "disabled_project.empty_state.intake.description",
    action: "disabled_project.empty_state.intake.primary_button.text",
    light: lightIntake,
    dark: darkIntake,
  },
} as const;

type Props = { workspaceSlug: string; projectId: string; feature: keyof typeof TURNED_OFF };

/**
 * A feature of the route's project turned off (P5a spec 2.5, P5b spec 2.1, P6a spec 2.3, 2.5, 2.6): it says so in the
 * feature's own words and picture, and only the project's admins may go to its settings to turn it on. The feature's
 * pages show it in their place, and read nothing.
 */
export const FeatureOff = observer(function FeatureOff({ workspaceSlug, projectId, feature }: Props) {
  const navigate = useNavigate();
  const { resolvedTheme } = useTheme();
  const { t } = useTranslation();
  const { getProjectRoleByWorkspaceSlugAndProjectId } = useUserPermissions();
  const role = getProjectRoleByWorkspaceSlugAndProjectId(workspaceSlug, projectId);
  const off = TURNED_OFF[feature];

  return (
    <div className="flex h-full w-full items-center justify-center">
      <div className="flex min-h-full min-w-full items-center justify-center overflow-y-auto px-5 py-10 md:px-20">
        <div className="flex max-w-[60rem] flex-col gap-5 md:min-w-[30rem]">
          <div className="flex shrink-0 flex-col gap-1.5">
            <h3 className="text-18 font-semibold">{t(off.title)}</h3>
            <p className="text-13">{t(off.description)}</p>
          </div>
          <img
            src={resolvedTheme === "light" ? off.light : off.dark}
            alt={t(off.title)}
            className="h-auto w-full"
            loading="lazy"
          />
          <div className="flex w-full shrink-0 items-center justify-center">
            <Button
              variant="primary"
              size="lg"
              onClick={() => navigate(`/${workspaceSlug}/settings/projects/${projectId}/features/${feature}`)}
              disabled={role !== EUserPermissions.ADMIN}
            >
              {t(off.action)}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
});
