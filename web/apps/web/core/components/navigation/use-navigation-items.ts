/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useMemo } from "react";
// nerve imports
import { CyclesOutline, IntakeOutline, ModuleOutline, ViewsOutline, WorkItemsOutline } from "@makeplane/propel/icons";
import type { Project, ProjectNavigation } from "@nerve/api-client";
import type { TNavigationItem } from "@/components/navigation/tab-navigation-root";
// hooks
import { useUserPermissions } from "@/hooks/store/user";
// lib
import { intakeEntryOn } from "@/lib/intake/intake-entry";
import { isMemberOrAdmin, type Role } from "@/lib/permissions";
import { viewEntryOn } from "@/lib/views/views-entry";

/**
 * The tabs a project offers a caller of role in it (undefined: he has none), in their order: those it has turned on and
 * his role opens; the intake's and the views' by their entry rules (P5a spec R21; P6a spec R14).
 */
function navigationItemsOf(workspaceSlug: string, project: Project, role: Role | undefined): TNavigationItem[] {
  const projectUrl = `/${workspaceSlug}/projects/${project.id}`;
  const items: (TNavigationItem | false)[] = [
    role !== undefined && {
      i18n_key: "sidebar.work_items",
      key: "work_items",
      href: `${projectUrl}/issues`,
      icon: WorkItemsOutline,
    },
    project.cycle_view &&
      isMemberOrAdmin(role) && {
        i18n_key: "sidebar.cycles",
        key: "cycles",
        href: `${projectUrl}/cycles`,
        icon: CyclesOutline,
      },
    project.module_view &&
      isMemberOrAdmin(role) && {
        i18n_key: "sidebar.modules",
        key: "modules",
        href: `${projectUrl}/modules`,
        icon: ModuleOutline,
      },
    viewEntryOn(project, role) && {
      i18n_key: "sidebar.views",
      key: "views",
      href: `${projectUrl}/views`,
      icon: ViewsOutline,
    },
    intakeEntryOn(project, role) && {
      i18n_key: "sidebar.intake",
      key: "intake",
      href: `${projectUrl}/intake`,
      icon: IntakeOutline,
    },
  ];
  return items.filter((item) => item !== false);
}

/**
 * Where a project opens for a caller of role in it: on the tab he chose for it (navigation, his tab bar there), while
 * it offers him that tab; else on its work items, as before his first visit of the session, which fetches his tab bar.
 */
export function openingUrlOf(
  workspaceSlug: string,
  project: Project,
  role: Role | undefined,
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
