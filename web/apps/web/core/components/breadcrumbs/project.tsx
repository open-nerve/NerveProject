/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { Logo } from "@nerve/propel/emoji-icon-picker";
import { ProjectsOutline } from "@makeplane/propel/icons";
// nerve imports
import { BreadcrumbNavigationSearchDropdown, Breadcrumbs } from "@nerve/ui";
import { SwitcherLabel } from "@/components/common/switcher-label";
// hooks
import { useProject } from "@/hooks/store/use-project";
import { useNavigate } from "react-router";

type TProjectBreadcrumbProps = {
  workspaceSlug: string;
  projectId: string;
};

export const ProjectBreadcrumb = observer(function ProjectBreadcrumb(props: TProjectBreadcrumbProps) {
  const { workspaceSlug, projectId } = props;
  // router
  const navigate = useNavigate();
  // store hooks
  const { joinedProjectIds, getProjectById } = useProject();
  const currentProjectDetails = getProjectById(projectId);

  if (!currentProjectDetails) return null;

  // derived values
  const switcherOptions = joinedProjectIds.map((targetProjectId) => {
    const project = getProjectById(targetProjectId);
    return {
      value: targetProjectId,
      query: project?.name ?? "",
      content: (
        <SwitcherLabel
          name={project?.name}
          logo_props={project?.logo_props}
          LabelIcon={ProjectsOutline}
          type="material"
        />
      ),
    };
  });

  return (
    <Breadcrumbs.Item
      component={
        <BreadcrumbNavigationSearchDropdown
          selectedItem={currentProjectDetails.id}
          navigationItems={switcherOptions}
          onChange={(value: string) => {
            navigate(`/${workspaceSlug}/projects/${value}/issues`);
          }}
          title={currentProjectDetails.name}
          icon={
            <span className="grid size-4 flex-shrink-0 place-items-center">
              <Logo logo={currentProjectDetails.logo_props} size={14} />
            </span>
          }
          handleOnClick={() => navigate(`/${workspaceSlug}/projects/${currentProjectDetails.id}/issues`)}
          shouldTruncate
        />
      }
      showSeparator={false}
    />
  );
});
