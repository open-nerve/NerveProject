/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useMemo } from "react";
// nerve imports
import { EUserPermissions } from "@nerve/constants";
import { CyclesOutline, IntakeOutline, ModuleOutline, ViewsOutline, WorkItemsOutline } from "@makeplane/propel/icons";
import type { Project, ProjectNavigation } from "@nerve/api-client";
import type { TNavigationItem } from "@/components/navigation/tab-navigation-root";
// hooks
import { useUserPermissions } from "@/hooks/store/user";
// lib
import { intakeEntryOn } from "@/lib/intake-entry";
import { viewEntryOn } from "@/lib/views-entry";

/**
 * The tabs a project offers a caller of role in it (undefined: he has none), in their order: those it has turned on and
 * his role opens; the intake's and the views' by their entry rules (P5a spec R21; P6a spec R14).
 */
function navigationItemsOf(
  workspaceSlug: string,
  project: Project,
  role: EUserPermissions | undefined
): TNavigationItem[] {
  const projectUrl = `/${workspaceSlug}/projects/${project.id}`;
  const items: TNavigationItem[] = [
    {
      i18n_key: "sidebar.work_items",
      key: "work_items",
      name: "Work items",
      href: `${projectUrl}/issues`,
      icon: WorkItemsOutline,
      access: [EUserPermissions.ADMIN, EUserPermissions.MEMBER, EUserPermissions.GUEST],
      shouldRender: true,
      sortOrder: 1,
    },
    {
      i18n_key: "sidebar.cycles",
      key: "cycles",
      name: "Cycles",
      href: `${projectUrl}/cycles`,
      icon: CyclesOutline,
      access: [EUserPermissions.ADMIN, EUserPermissions.MEMBER],
      shouldRender: project.cycle_view,
      sortOrder: 2,
    },
    {
      i18n_key: "sidebar.modules",
      key: "modules",
      name: "Modules",
      href: `${projectUrl}/modules`,
      icon: ModuleOutline,
      access: [EUserPermissions.ADMIN, EUserPermissions.MEMBER],
      shouldRender: project.module_view,
      sortOrder: 3,
    },
    {
      i18n_key: "sidebar.views",
      key: "views",
      name: "Views",
      href: `${projectUrl}/views`,
      icon: ViewsOutline,
      access: [EUserPermissions.ADMIN, EUserPermissions.MEMBER, EUserPermissions.GUEST],
      shouldRender: viewEntryOn(project, role),
      sortOrder: 4,
    },
    {
      i18n_key: "sidebar.intake",
      key: "intake",
      name: "Intake",
      href: `${projectUrl}/intake`,
      icon: IntakeOutline,
      access: [EUserPermissions.ADMIN, EUserPermissions.MEMBER, EUserPermissions.GUEST],
      shouldRender: intakeEntryOn(project, role),
      sortOrder: 6,
    },
  ];
  return items.filter((item) => item.shouldRender && role !== undefined && item.access.includes(role));
}

/**
 * Where a project opens for a caller of role in it: on the tab he chose for it (navigation, his tab bar there), while
 * it offers him that tab; else on its work items, as before his first visit of the session, which fetches his tab bar.
 */
export function openingUrlOf(
  workspaceSlug: string,
  project: Project,
  role: EUserPermissions | undefined,
  navigation: ProjectNavigation | undefined
): string {
  const chosen = navigationItemsOf(workspaceSlug, project, role).find((item) => item.key === navigation?.default_tab);
  return chosen?.href ?? `/${workspaceSlug}/projects/${project.id}/issues`;
}

type UseNavigationItemsProps = {
  workspaceSlug: string;
  projectId: string;
  project?: Project;
};

/** The tabs the project offers the caller, by his role in it. */
export const useNavigationItems = ({
  workspaceSlug,
  projectId,
  project,
}: UseNavigationItemsProps): TNavigationItem[] => {
  const { getProjectRoleByWorkspaceSlugAndProjectId } = useUserPermissions();
  const role = getProjectRoleByWorkspaceSlugAndProjectId(workspaceSlug, projectId);
  return useMemo(
    () => (project ? navigationItemsOf(workspaceSlug, project, role) : []),
    [workspaceSlug, project, role]
  );
};
