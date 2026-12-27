/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// nerve imports
import { EUserPermissionsLevel } from "@nerve/constants";
import { EUserProjectRoles, EUserWorkspaceRoles } from "@nerve/types";
// hooks
import { useProject } from "@/hooks/store/use-project";
import { useUser } from "@/hooks/store/user";
// lib
import { intakeEntryOn } from "@/lib/intake/intake-entry";
import { planningEntryOn, type PlanningDomain } from "@/lib/planning-switch";
import type { TPowerKContext } from "@/lib/power-k/types";
import { viewEntryOn } from "@/lib/views/views-entry";

const inWorkspace = (ctx: TPowerKContext) => Boolean(ctx.params.workspaceSlug);
const inProject = (ctx: TPowerKContext) => Boolean(ctx.params.workspaceSlug && ctx.params.projectId);
const outsideProject = (ctx: TPowerKContext) => inWorkspace(ctx) && !inProject(ctx);

/**
 * Where the navigation commands are offered, by the address's workspace and project (never the router's): there, to the
 * members of the one or of the other, and by the entry rules of the project's cycles and modules (P7c spec 2.2, R2),
 * its views (P6a spec R14) and its intake (P5a spec R21), as the sidebar and the tab bar offer the ways into them.
 */
export function useNavigationOffers() {
  // store hooks
  const {
    permission: { allowPermissions, getProjectRoleByWorkspaceSlugAndProjectId },
  } = useUser();
  const { getProjectById } = useProject();
  // derived values
  const isWorkspaceMember = (ctx: TPowerKContext) =>
    allowPermissions(
      [EUserWorkspaceRoles.ADMIN, EUserWorkspaceRoles.MEMBER],
      EUserPermissionsLevel.WORKSPACE,
      ctx.params.workspaceSlug
    );
  const isProjectMember = (ctx: TPowerKContext) =>
    allowPermissions(
      [EUserProjectRoles.ADMIN, EUserProjectRoles.MEMBER],
      EUserPermissionsLevel.PROJECT,
      ctx.params.workspaceSlug,
      ctx.params.projectId
    );
  /** The address's project, and the caller's role in it. */
  const projectAndRole = ({ params: { workspaceSlug, projectId } }: TPowerKContext) =>
    [
      getProjectById(projectId),
      workspaceSlug ? getProjectRoleByWorkspaceSlugAndProjectId(workspaceSlug, projectId) : undefined,
    ] as const;
  const planning = (domain: PlanningDomain) => (ctx: TPowerKContext) =>
    inProject(ctx) && planningEntryOn(...projectAndRole(ctx), domain);

  return {
    inWorkspace,
    inProject,
    outsideProject,
    toWorkspaceMember: (ctx: TPowerKContext) => inWorkspace(ctx) && isWorkspaceMember(ctx),
    toWorkspaceMemberOutsideProject: (ctx: TPowerKContext) => outsideProject(ctx) && isWorkspaceMember(ctx),
    toProjectMember: (ctx: TPowerKContext) => inProject(ctx) && isProjectMember(ctx),
    cycles: planning("cycles"),
    modules: planning("modules"),
    views: (ctx: TPowerKContext) => inProject(ctx) && viewEntryOn(...projectAndRole(ctx)),
    intake: (ctx: TPowerKContext) => inProject(ctx) && intakeEntryOn(...projectAndRole(ctx)),
  };
}
