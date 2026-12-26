/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { computedFn } from "mobx-utils";
// nerve imports
import type { Issue, WorkspaceRole } from "@nerve/api-client";
import type { TUserPermissions, TUserPermissionsLevel } from "@nerve/constants";
import { EUserPermissions, EUserPermissionsLevel } from "@nerve/constants";
import type { EUserProjectRoles } from "@nerve/types";
import { EUserWorkspaceRoles } from "@nerve/types";
// lib
import { planningOn, type PlanningDomain } from "@/lib/planning-switch";
import { viewEntryOn } from "@/lib/views-entry";
// store
import type { RootStore } from "@/store/root.store";

type ETempUserRole = TUserPermissions | EUserWorkspaceRoles | EUserProjectRoles; // TODO: Remove this once user permissions are enums in @nerve/constants

export interface IUserPermissionStore {
  getWorkspaceRoleByWorkspaceSlug: (workspaceSlug: string) => WorkspaceRole | undefined;
  getProjectRoleByWorkspaceSlugAndProjectId: (
    workspaceSlug: string,
    projectId?: string
  ) => EUserPermissions | undefined;
  allowPermissions: (
    allowPermissions: ETempUserRole[],
    level: TUserPermissionsLevel,
    workspaceSlug?: string,
    projectId?: string,
    onPermissionAllowed?: () => boolean
  ) => boolean;
  canCreateProject: (workspaceSlug: string | undefined) => boolean;
  canWriteCycles: (workspaceSlug: string, projectId: string | undefined) => boolean;
  canDeleteCycle: (workspaceSlug: string, projectId: string | undefined, createdByCaller: boolean) => boolean;
  canWriteModules: (workspaceSlug: string, projectId: string | undefined) => boolean;
  canDeleteModule: (workspaceSlug: string, projectId: string | undefined, createdByCaller: boolean) => boolean;
  canCreateView: (workspaceSlug: string, projectId: string | undefined) => boolean;
  canWriteIssue: (workspaceSlug: string | undefined, issue: Pick<Issue, "project_id">) => boolean;
  canDeleteIssue: (workspaceSlug: string | undefined, issue: Pick<Issue, "project_id" | "created_by_id">) => boolean;
}

/**
 * @description The caller's permissions, as his pages check them (M3 design 7.3): his role in a workspace is the one
 * nerve gives with the workspace (Workspace.role), his role in a project the one nerve gives with the project
 * (Project.member_role, 7.2). Both are read from the stores of his workspaces and projects, which hold them by id and
 * no longer give a workspace he left, or its projects (v0 design 7.7).
 */
export class UserPermissionStore implements IUserPermissionStore {
  constructor(protected store: RootStore) {}

  /**
   * @description Returns the caller's role in the workspace, from the caller's workspaces; undefined while they are
   * not fetched, or for a workspace the caller is not a member of
   * @param { string } workspaceSlug
   * @returns { WorkspaceRole | undefined }
   */
  getWorkspaceRoleByWorkspaceSlug = computedFn(
    (workspaceSlug: string): WorkspaceRole | undefined =>
      this.store.workspaceRoot.getWorkspaceBySlug(workspaceSlug)?.role
  );

  /**
   * @description Returns the caller's role in a project of the workspace: none until he is its member (nerve gives
   * member_role null to one who only sees it), and then the admin's for a workspace admin, as nerve decides (3.4)
   * @param { string } workspaceSlug
   * @param { string } projectId
   * @returns { EUserPermissions | undefined }
   */
  getProjectRoleByWorkspaceSlugAndProjectId = computedFn(
    (workspaceSlug: string, projectId?: string): EUserPermissions | undefined => {
      const workspace = this.store.workspaceRoot.getWorkspaceBySlug(workspaceSlug);
      const project = this.store.projectRoot.project.getProjectById(projectId);
      if (!workspace || project?.workspace_id !== workspace.id || project.member_role === null) return undefined;
      return workspace.role === EUserWorkspaceRoles.ADMIN ? EUserPermissions.ADMIN : project.member_role;
    }
  );

  // action helpers
  /**
   * @description Returns whether the user has the permission to perform an action
   * @param { TUserPermissions[] } allowPermissions
   * @param { TUserPermissionsLevel } level
   * @param { string } workspaceSlug
   * @param { string } projectId
   * @param { () => boolean } onPermissionAllowed
   * @returns { boolean }
   */
  allowPermissions = (
    allowPermissions: ETempUserRole[],
    level: TUserPermissionsLevel,
    workspaceSlug?: string,
    projectId?: string,
    onPermissionAllowed?: () => boolean
  ): boolean => {
    const { workspaceSlug: currentWorkspaceSlug, projectId: currentProjectId } = this.store.router;
    if (!workspaceSlug) workspaceSlug = currentWorkspaceSlug;
    if (!projectId) projectId = currentProjectId;

    let currentUserRole: TUserPermissions | undefined = undefined;

    if (level === EUserPermissionsLevel.WORKSPACE) {
      currentUserRole = workspaceSlug ? this.getWorkspaceRoleByWorkspaceSlug(workspaceSlug) : undefined;
    }

    if (level === EUserPermissionsLevel.PROJECT) {
      currentUserRole = (workspaceSlug &&
        projectId &&
        this.getProjectRoleByWorkspaceSlugAndProjectId(workspaceSlug, projectId)) as EUserPermissions | undefined;
    }

    if (typeof currentUserRole === "string") {
      currentUserRole = parseInt(currentUserRole);
    }

    if (currentUserRole && typeof currentUserRole === "number" && allowPermissions.includes(currentUserRole)) {
      if (onPermissionAllowed) {
        return onPermissionAllowed();
      } else {
        return true;
      }
    }

    return false;
  };

  /**
   * @description Whether the caller may create a project in the workspace named: its admins and members, not its
   * guests, as nerve's project.create rule decides (access/domain/rules.go); none in no workspace named (the page
   * names it from its route, never from the address the router store holds)
   * @param { string | undefined } workspaceSlug
   * @returns { boolean }
   */
  canCreateProject = (workspaceSlug: string | undefined): boolean => {
    const role = workspaceSlug === undefined ? undefined : this.getWorkspaceRoleByWorkspaceSlug(workspaceSlug);
    return role === EUserWorkspaceRoles.ADMIN || role === EUserWorkspaceRoles.MEMBER;
  };

  /**
   * @description Whether the caller may write the cycles of the project of the workspace named (make one, change,
   * archive or restore one, transfer its work items), as nerve's cycle.write decides (access/domain/decide.go, M6
   * design 3.7): his role in the project is an admin's or a member's (an admin's for the workspace's admin), and nerve
   * takes a write of the project's cycles from him at all (planningWritesRefused: not while it shows him only his own
   * work items there, nor once the project is archived, nor while its cycles are turned off; planning/app/lock.go)
   * @param { string } workspaceSlug
   * @param { string } projectId
   * @returns { boolean }
   */
  canWriteCycles = (workspaceSlug: string, projectId: string | undefined): boolean =>
    this.canWritePlanning(workspaceSlug, projectId, "cycles");

  /**
   * @description Whether the caller may delete a cycle of the project of the workspace named, created by him or not,
   * as nerve's cycle.delete decides (decide.go): the project's admins may, and the workspace's admin, and the cycle's
   * creator while his role in the project, not the workspace's, is an admin's or a member's (AllowCreator); none while
   * nerve refuses him every write of the project's cycles (planningWritesRefused), a deletion being one
   * @param { string } workspaceSlug
   * @param { string } projectId
   * @param { boolean } createdByCaller
   * @returns { boolean }
   */
  canDeleteCycle = (workspaceSlug: string, projectId: string | undefined, createdByCaller: boolean): boolean =>
    this.canDeletePlanning(workspaceSlug, projectId, createdByCaller, "cycles");

  /**
   * @description Whether the caller may write the modules of the project of the workspace named (make one, change
   * one, its members and links among its fields, archive or restore one), as nerve's module.write decides (decide.go,
   * M6 design 3.7, 3.8; P6a spec 2.3, R5): as a cycle's, his role in the project is an admin's or a member's, and
   * nerve takes a write of the project's modules from him at all (planningWritesRefused, by module_view)
   * @param { string } workspaceSlug
   * @param { string } projectId
   * @returns { boolean }
   */
  canWriteModules = (workspaceSlug: string, projectId: string | undefined): boolean =>
    this.canWritePlanning(workspaceSlug, projectId, "modules");

  /**
   * @description Whether the caller may delete a module of the project of the workspace named, created by him or
   * not, as nerve's module.delete decides (decide.go): as a cycle's, the project's admins and the workspace's admin,
   * and the module's creator while his role in the project is an admin's or a member's; none while nerve refuses him
   * every write of the project's modules (planningWritesRefused)
   * @param { string } workspaceSlug
   * @param { string } projectId
   * @param { boolean } createdByCaller
   * @returns { boolean }
   */
  canDeleteModule = (workspaceSlug: string, projectId: string | undefined, createdByCaller: boolean): boolean =>
    this.canDeletePlanning(workspaceSlug, projectId, createdByCaller, "modules");

  /**
   * @description Whether the caller may make a view of the project of the workspace named (P6a spec 2.2, R4), as
   * nerve's view.create decides (rules.go): the ways into its views are his (viewEntryOn) and his role in it is an
   * admin's or a member's. None once it is archived: nerve would take the view, which no page of the project then shows
   * @param { string } workspaceSlug
   * @param { string } projectId
   * @returns { boolean }
   */
  canCreateView = (workspaceSlug: string, projectId: string | undefined): boolean => {
    const project = this.store.projectRoot.project.getProjectById(projectId);
    const role = this.getProjectRoleByWorkspaceSlugAndProjectId(workspaceSlug, projectId);
    return viewEntryOn(project, role) && role !== EUserPermissions.GUEST && !project?.archived_at;
  };

  /**
   * @description Whether the caller may write the work item, of a project of the workspace named: edit it, take it out
   * of its cycle or a module, copy it within its project, archive it or restore it, which nerve decides alike
   * (issue.update, issue.create, issue.archive: rules.go): the project's admins and members may, and the workspace's
   * admin who is of the project; none may once the project is archived. Whether it is one to archive or to restore, its
   * state (ARCHIVABLE_STATE_GROUPS) and its own archived_at say, not the caller's role
   * @param { string } workspaceSlug
   * @param { Issue } issue
   * @returns { boolean }
   */
  canWriteIssue = (workspaceSlug: string | undefined, issue: Pick<Issue, "project_id">): boolean => {
    const role = this.writingRole(workspaceSlug, issue);
    return role === EUserPermissions.ADMIN || role === EUserPermissions.MEMBER;
  };

  /**
   * @description Whether the caller may delete the work item, of a project of the workspace named, as nerve's
   * issue.delete decides (decide.go): the project's admins may, and the workspace's admin who is of the project, and
   * who created it while their role in the project is a member's or above (AllowCreator); none may once the project is
   * archived (delete_core.go), a work item archived itself is deleted as any other
   * @param { string } workspaceSlug
   * @param { Issue } issue
   * @returns { boolean }
   */
  canDeleteIssue = (workspaceSlug: string | undefined, issue: Pick<Issue, "project_id" | "created_by_id">): boolean => {
    const role = this.writingRole(workspaceSlug, issue);
    return (
      role === EUserPermissions.ADMIN ||
      (role === EUserPermissions.MEMBER && issue.created_by_id === this.store.user.data?.id)
    );
  };

  /**
   * The caller's role in the work item's project, of the workspace named, by which nerve decides a write of the work
   * item; none once the project is archived, for nerve then refuses every one (409 project.archived), whatever the role.
   */
  private writingRole(
    workspaceSlug: string | undefined,
    { project_id }: Pick<Issue, "project_id">
  ): EUserPermissions | undefined {
    if (workspaceSlug === undefined || this.store.projectRoot.project.getProjectById(project_id)?.archived_at)
      return undefined;
    return this.getProjectRoleByWorkspaceSlugAndProjectId(workspaceSlug, project_id);
  }

  /** Whether the caller may write the project's cycles or modules (canWriteCycles, canWriteModules). */
  private canWritePlanning(workspaceSlug: string, projectId: string | undefined, domain: PlanningDomain): boolean {
    const role = this.getProjectRoleByWorkspaceSlugAndProjectId(workspaceSlug, projectId);
    return (
      (role === EUserPermissions.ADMIN || role === EUserPermissions.MEMBER) &&
      !this.planningWritesRefused(projectId, domain)
    );
  }

  /** Whether the caller may delete a cycle or a module of the project (canDeleteCycle, canDeleteModule). */
  private canDeletePlanning(
    workspaceSlug: string,
    projectId: string | undefined,
    createdByCaller: boolean,
    domain: PlanningDomain
  ): boolean {
    const role = this.getProjectRoleByWorkspaceSlugAndProjectId(workspaceSlug, projectId);
    if (role === undefined || this.planningWritesRefused(projectId, domain)) return false;
    const projectRole = this.store.projectRoot.project.getProjectById(projectId)?.member_role;
    const creatorRole = projectRole === EUserPermissions.ADMIN || projectRole === EUserPermissions.MEMBER;
    return role === EUserPermissions.ADMIN || (createdByCaller && creatorRole);
  }

  /**
   * Whether nerve refuses the caller every write of the project's cycles or modules (domain), whatever his role, as
   * planning/app/lock.go decides each (decideOn): it shows him only his own work items there (its grant's OwnOnly,
   * decide.go: by his role in the project alone, a guest's, though the workspace's admin, of a project not showing its
   * guests every work item), 403; or the project is archived (project.archived), 409; or the domain is turned off in it
   * (planningOn: cycle_view, module_view; turnedOff, planning.cycles_disabled, planning.modules_disabled), 409. A
   * project the caller is not given has no cycles nor modules he writes either.
   */
  private planningWritesRefused(projectId: string | undefined, domain: PlanningDomain): boolean {
    const project = this.store.projectRoot.project.getProjectById(projectId);
    if (!project || project.archived_at || !planningOn(project, domain)) return true;
    return project.member_role === EUserPermissions.GUEST && !project.guest_view_all_features;
  }
}
