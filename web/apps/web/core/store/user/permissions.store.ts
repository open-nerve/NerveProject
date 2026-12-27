/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { computedFn } from "mobx-utils";
// nerve imports
import type { Issue, WorkspaceRole } from "@nerve/api-client";
// lib
import {
  allows,
  isAdmin,
  isGuest,
  levelOf,
  type Action,
  type ProjectAction,
  type Role,
  type WorkspaceAction,
} from "@/lib/permissions";
import { planningOn, type PlanningDomain } from "@/lib/planning-switch";
import { viewEntryOn } from "@/lib/views/views-entry";
// store
import type { RootStore } from "@/store/root.store";

/** The rules by which nerve decides the writes of a project's cycles and of its modules. */
const PLANNING = {
  cycles: { write: "cycle.write", delete: "cycle.delete" },
  modules: { write: "module.write", delete: "module.delete" },
} as const satisfies Record<PlanningDomain, Record<"write" | "delete", ProjectAction>>;

export interface IUserPermissionStore {
  getWorkspaceRoleByWorkspaceSlug: (workspaceSlug: string) => WorkspaceRole | undefined;
  getProjectRoleByWorkspaceSlugAndProjectId: (workspaceSlug: string, projectId?: string) => Role | undefined;
  /** Whether nerve's rule of action allows the caller, in the workspace named or in its project (lib/permissions.ts). */
  can: {
    (action: WorkspaceAction, workspaceSlug: string | undefined): boolean;
    (action: ProjectAction, workspaceSlug: string | undefined, projectId: string | undefined): boolean;
  };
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
  constructor(private readonly store: RootStore) {}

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
   * @returns { Role | undefined }
   */
  getProjectRoleByWorkspaceSlugAndProjectId = computedFn(
    (workspaceSlug: string, projectId?: string): Role | undefined => {
      const workspace = this.store.workspaceRoot.getWorkspaceBySlug(workspaceSlug);
      const project = this.store.projectRoot.project.getProjectById(projectId);
      if (!workspace || project?.workspace_id !== workspace.id || project.member_role === null) return undefined;
      return isAdmin(workspace.role) ? workspace.role : project.member_role;
    }
  );

  /**
   * @description Whether nerve's rule of action allows the caller, by his role in the workspace named, or in the project
   * for an action of a project; nothing in none named (the page names them from its route, never from the address the
   * router store holds)
   * @param { Action } action
   * @param { string } workspaceSlug
   * @param { string } projectId
   * @returns { boolean }
   */
  can = (action: Action, workspaceSlug: string | undefined, projectId?: string): boolean => {
    if (!workspaceSlug) return false;
    const role =
      levelOf(action) === "workspace"
        ? this.getWorkspaceRoleByWorkspaceSlug(workspaceSlug)
        : this.getProjectRoleByWorkspaceSlugAndProjectId(workspaceSlug, projectId);
    return allows(action, role);
  };

  /**
   * @description Whether the caller may create a project in the workspace named: its admins and members, not its
   * guests, as nerve's project.create decides
   * @param { string | undefined } workspaceSlug
   * @returns { boolean }
   */
  canCreateProject = (workspaceSlug: string | undefined): boolean => this.can("project.create", workspaceSlug);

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
    return viewEntryOn(project, role) && allows("view.create", role) && !project?.archived_at;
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
  canWriteIssue = (workspaceSlug: string | undefined, issue: Pick<Issue, "project_id">): boolean =>
    allows("issue.update", this.writingRole(workspaceSlug, issue));

  /**
   * @description Whether the caller may delete the work item, of a project of the workspace named, as nerve's
   * issue.delete decides (decide.go): the project's admins may, and the workspace's admin who is of the project, and
   * who created it while their role in the project is a member's or above (AllowCreator); none may once the project is
   * archived (delete_core.go), a work item archived itself is deleted as any other
   * @param { string } workspaceSlug
   * @param { Issue } issue
   * @returns { boolean }
   */
  canDeleteIssue = (workspaceSlug: string | undefined, issue: Pick<Issue, "project_id" | "created_by_id">): boolean =>
    allows(
      "issue.delete",
      this.writingRole(workspaceSlug, issue),
      this.store.user.data !== undefined && issue.created_by_id === this.store.user.data.id
    );

  /**
   * The caller's role in the work item's project, of the workspace named, by which nerve decides a write of the work
   * item; none once the project is archived, for nerve then refuses every one (409 project.archived), whatever the role.
   */
  private writingRole(workspaceSlug: string | undefined, { project_id }: Pick<Issue, "project_id">): Role | undefined {
    if (workspaceSlug === undefined || this.store.projectRoot.project.getProjectById(project_id)?.archived_at)
      return undefined;
    return this.getProjectRoleByWorkspaceSlugAndProjectId(workspaceSlug, project_id);
  }

  /** Whether the caller may write the project's cycles or modules (canWriteCycles, canWriteModules). */
  private canWritePlanning(workspaceSlug: string, projectId: string | undefined, domain: PlanningDomain): boolean {
    return this.can(PLANNING[domain].write, workspaceSlug, projectId) && !this.planningWritesRefused(projectId, domain);
  }

  /** Whether the caller may delete a cycle or a module of the project (canDeleteCycle, canDeleteModule). */
  private canDeletePlanning(
    workspaceSlug: string,
    projectId: string | undefined,
    createdByCaller: boolean,
    domain: PlanningDomain
  ): boolean {
    const role = this.getProjectRoleByWorkspaceSlugAndProjectId(workspaceSlug, projectId);
    return allows(PLANNING[domain].delete, role, createdByCaller) && !this.planningWritesRefused(projectId, domain);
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
    return isGuest(project.member_role) && !project.guest_view_all_features;
  }
}
