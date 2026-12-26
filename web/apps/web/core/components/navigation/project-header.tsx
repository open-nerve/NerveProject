/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useMemo } from "react";
import { observer } from "mobx-react";
// nerve imports
import { ProjectsOutline } from "@makeplane/propel/icons";
import { useTranslation } from "@nerve/i18n";
import type { ICustomSearchSelectOption } from "@nerve/types";
import { CustomSearchSelect } from "@nerve/ui";
// hooks
import { useProject } from "@/hooks/store/use-project";
import { useProjectPreferences } from "@/hooks/store/use-project-preferences";
import { useUserPermissions } from "@/hooks/store/user";
import { useNavigate } from "react-router";
// local imports
import { SwitcherLabel } from "../common/switcher-label";
import { ProjectHeaderButton } from "./project-header-button";
import { openingUrlOf } from "./use-navigation-items";

type TProjectHeaderProps = {
  workspaceSlug: string;
  projectId: string;
};

export const ProjectHeader = observer(function ProjectHeader(props: TProjectHeaderProps) {
  const { workspaceSlug, projectId } = props;
  // router
  const navigate = useNavigate();
  const { t } = useTranslation();
  // store hooks
  const { joinedProjectIds, getProjectById } = useProject();
  const { getProjectRoleByWorkspaceSlugAndProjectId } = useUserPermissions();
  const { getNavigation } = useProjectPreferences();

  // Get current project details
  const currentProjectDetails = getProjectById(projectId);

  // Memoize switcher options to prevent recalculation on every render
  const switcherOptions = useMemo<ICustomSearchSelectOption[]>(
    () =>
      joinedProjectIds
        .map((id): ICustomSearchSelectOption | null => {
          const project = getProjectById(id);
          if (!project) return null;

          return {
            value: id,
            query: project.name,
            content: (
              <SwitcherLabel
                name={project.name}
                logo_props={project.logo_props}
                LabelIcon={ProjectsOutline}
                type="material"
              />
            ),
          };
        })
        .filter((option): option is ICustomSearchSelectOption => option !== null),
    [joinedProjectIds, getProjectById]
  );

  const handleProjectChange = (value: string) => {
    const project = getProjectById(value);
    if (!project || value === projectId) return;
    const role = getProjectRoleByWorkspaceSlugAndProjectId(workspaceSlug, value);
    navigate(openingUrlOf(workspaceSlug, project, role, getNavigation(value)));
  };

  // Early return if no project details
  if (!currentProjectDetails) return null;

  return (
    <CustomSearchSelect
      options={switcherOptions}
      value={currentProjectDetails.id}
      onChange={handleProjectChange}
      customButton={currentProjectDetails ? <ProjectHeaderButton project={currentProjectDetails} /> : null}
      className="h-full rounded"
      customButtonClassName="group flex items-center gap-0.5 rounded-sm hover:bg-surface-2 outline-none cursor-pointer h-full"
      searchPlaceholder={t("search")}
      noResultsMessage={t("common.search.no_matches_found")}
      loadingMessage={t("loading")}
    />
  );
});
