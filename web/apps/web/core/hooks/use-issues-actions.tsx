import type { IssueDrop } from "@/store/issue/issue-writes";
import type { PagedGroups } from "@/lib/paged-groups";
import type { IssueListOptions } from "@/lib/issue-filters";
import type { IssueListBinding } from "@/store/issue/helpers/issue-list-binding";
/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { Issue, IssueCreate } from "@nerve/api-client";

/* eslint-disable react-hooks/exhaustive-deps */
import { useCallback, useMemo } from "react";
// types
import { useParams } from "react-router";
import type { TSupportedFilterTypeForUpdate } from "@nerve/constants";
import { EUserPermissions } from "@nerve/constants";
import type { TProfileViews, TSupportedFilterForUpdate, IssueChange } from "@nerve/types";
import { EIssuesStoreType } from "@nerve/types";
import type { SelectionSubmitResult } from "@/components/core/modals/existing-issues-list-modal";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { settleEach, WRITES_PER_PROJECT } from "@/lib/settle-each";
import { useIssues } from "./store/use-issues";
import { useGlobalIssueActions } from "./use-global-issue-actions";
import { usePlanningPageIssueActions } from "./use-planning-page-issue-actions";
import { useProjectViewIssueActions } from "./use-project-view-issue-actions";
import { useProjectPreferencesFollow } from "./use-project-preferences-follow";
import { useUserPermissions } from "./store/user";

export interface IssueActions {
  /** Makes the page's list the one its store shows, and gives it; none where the caller may not read it. */
  selectIssues: (options: IssueListOptions, viewId?: TProfileViews) => IssueListBinding | undefined;
  fetchNextIssues: (groupId?: string, subGroupId?: string) => Promise<PagedGroups | undefined>;
  removeIssue: (projectId: string | undefined | null, issueId: string) => Promise<void>;
  /** A cycle's or a module's page's removal of a work item from its cycle or module (P6b spec 2.2, 2.5). */
  removeIssueFromView?: (projectId: string | undefined | null, issueId: string) => Promise<void>;
  /**
   * Adds existing work items of the route's project to the page (P7b spec 2.9, R6), one change of each, no more at once
   * than nerve takes; each one's outcome: a cycle's or a module's page joins them to its cycle or module, with what the
   * caller gives; the project's page sends what the caller gives.
   */
  addIssuesToView?: (ids: readonly string[], extra?: IssueChange) => Promise<SelectionSubmitResult>;
  /** A creation as the page makes it: a cycle's or a module's page's joins the page while it takes work items. */
  createIssue?: (projectId: string | undefined | null, data: IssueCreate) => Promise<Issue | undefined>;
  /** A form's creation: what the form gives, nothing of the page added (P7a spec 2.6, R2); elsewhere createIssue. */
  createIssueAsGiven?: (projectId: string | undefined | null, data: IssueCreate) => Promise<Issue | undefined>;
  updateIssue?: (projectId: string | undefined | null, issueId: string, change: IssueChange) => Promise<void>;
  /** A drop's change, made in the write's turn from the work item then held (P7b spec 2.7, R3). */
  dropIssue?: (
    projectId: string,
    issueId: string,
    makeChange: (held: Issue) => IssueChange,
    drop: IssueDrop
  ) => Promise<void>;
  archiveIssue?: (projectId: string | undefined | null, issueId: string) => Promise<void>;
  restoreIssue?: (projectId: string | undefined | null, issueId: string) => Promise<void>;
  updateFilters: (
    projectId: string,
    filterType: TSupportedFilterTypeForUpdate,
    filters: TSupportedFilterForUpdate
  ) => Promise<void>;
}

export function useIssuesActions(storeType: EIssuesStoreType): IssueActions;
export function useIssuesActions(storeType: EIssuesStoreType | undefined): IssueActions | undefined;
export function useIssuesActions(storeType: EIssuesStoreType | undefined): IssueActions | undefined {
  const projectIssueActions = useProjectIssueActions();
  const profileIssueActions = useProfileIssueActions();
  const archivedIssueActions = useArchivedIssueActions();
  const cycleIssueActions = usePlanningPageIssueActions(EIssuesStoreType.CYCLE);
  const moduleIssueActions = usePlanningPageIssueActions(EIssuesStoreType.MODULE);
  const projectViewIssueActions = useProjectViewIssueActions();
  const globalIssueActions = useGlobalIssueActions();

  switch (storeType) {
    case undefined:
      return undefined;
    case EIssuesStoreType.PROFILE:
      return profileIssueActions;
    case EIssuesStoreType.ARCHIVED:
      return archivedIssueActions;
    case EIssuesStoreType.CYCLE:
      return cycleIssueActions;
    case EIssuesStoreType.MODULE:
      return moduleIssueActions;
    case EIssuesStoreType.PROJECT:
    case EIssuesStoreType.DEFAULT:
      return projectIssueActions;
    case EIssuesStoreType.PROJECT_VIEW:
      return projectViewIssueActions;
    case EIssuesStoreType.GLOBAL:
      return globalIssueActions;
    case EIssuesStoreType.WORKSPACE_DRAFT:
      throw new Error(`Unsupported issue store: ${storeType}`);
    default:
      throw new Error(`Unsupported issue store: ${String(storeType satisfies never)}`);
  }
}

const useProjectIssueActions = () => {
  // router
  const { workspaceSlug, projectId: routeProjectId } = useParams();
  // store hooks
  const { issues, issuesFilter } = useIssues(EIssuesStoreType.PROJECT);
  const follow = useProjectPreferencesFollow();
  const permission = useUserPermissions();
  const role =
    workspaceSlug && routeProjectId
      ? permission.getProjectRoleByWorkspaceSlugAndProjectId(workspaceSlug, routeProjectId)
      : undefined;

  const selectIssues = useCallback(
    (options: IssueListOptions) => {
      if (!workspaceSlug || !routeProjectId || role === undefined) return undefined;
      return issues.selectIssues(workspaceSlug, routeProjectId, options);
    },
    [issues.selectIssues, workspaceSlug, routeProjectId, role]
  );
  const fetchNextIssues = useCallback(
    async (groupId?: string, subGroupId?: string) => {
      if (!workspaceSlug || !routeProjectId || role === undefined) return;
      return issues.fetchNextIssues(workspaceSlug, routeProjectId, groupId, subGroupId);
    },
    [issues.fetchNextIssues, workspaceSlug, routeProjectId, role]
  );

  const createIssue = useCallback(
    async (projectId: string | undefined | null, data: IssueCreate) => {
      if (!workspaceSlug || !projectId) return;
      return await issues.createIssue(workspaceSlug, projectId, data);
    },
    [issues.createIssue, workspaceSlug]
  );
  const updateIssue = useCallback(
    async (projectId: string | undefined | null, issueId: string, change: IssueChange) => {
      if (!workspaceSlug || !projectId) return;
      return await issues.updateIssue(workspaceSlug, projectId, issueId, change);
    },
    [issues.updateIssue, workspaceSlug]
  );
  const dropIssue = useCallback(
    async (targetProject: string, issueId: string, makeChange: (held: Issue) => IssueChange, drop: IssueDrop) => {
      if (!workspaceSlug) return;
      await issues.dropIssue(workspaceSlug, targetProject, issueId, makeChange, drop);
    },
    [issues, workspaceSlug]
  );
  const removeIssue = useCallback(
    async (projectId: string | undefined | null, issueId: string) => {
      if (!workspaceSlug || !projectId) return;
      return await issues.removeIssue(workspaceSlug, projectId, issueId);
    },
    [issues.removeIssue, workspaceSlug]
  );
  const archiveIssue = useCallback(
    async (projectId: string | undefined | null, issueId: string) => {
      if (!workspaceSlug || !projectId) return;
      return await issues.archiveIssue(workspaceSlug, projectId, issueId);
    },
    [issues.archiveIssue, workspaceSlug]
  );
  // what the caller gives each of the work items of the route's project, and only that (a calendar's day, M4 I4)
  const addIssuesToView = useCallback(
    async (ids: readonly string[], extra: IssueChange = {}) => {
      if (!workspaceSlug || !routeProjectId) throw new SessionChangedError();
      return await settleEach(ids, WRITES_PER_PROJECT, (id) =>
        issues.updateIssue(workspaceSlug, routeProjectId, id, extra)
      );
    },
    [issues, workspaceSlug, routeProjectId]
  );

  const updateFilters = useCallback(
    async (projectId: string, filterType: TSupportedFilterTypeForUpdate, filters: TSupportedFilterForUpdate) => {
      if (!workspaceSlug) return;
      return await follow(workspaceSlug, projectId, () =>
        issuesFilter.updateFilters(workspaceSlug, projectId, filterType, filters)
      );
    },
    [issuesFilter.updateFilters, workspaceSlug, follow]
  );

  return useMemo(
    () => ({
      selectIssues,
      fetchNextIssues,
      createIssue,
      createIssueAsGiven: createIssue,
      updateIssue,
      removeIssue,
      addIssuesToView,
      archiveIssue,
      dropIssue,
      updateFilters,
    }),
    [
      selectIssues,
      fetchNextIssues,
      createIssue,
      updateIssue,
      removeIssue,
      addIssuesToView,
      archiveIssue,
      dropIssue,
      updateFilters,
    ]
  );
};

const useProfileIssueActions = () => {
  // router
  const { workspaceSlug, userId } = useParams();
  // store hooks
  const { issues, issuesFilter } = useIssues(EIssuesStoreType.PROFILE);
  const permission = useUserPermissions();
  const role = workspaceSlug ? permission.getWorkspaceRoleByWorkspaceSlug(workspaceSlug) : undefined;
  const allowed = role === EUserPermissions.ADMIN || role === EUserPermissions.MEMBER;

  const selectIssues = useCallback(
    (options: IssueListOptions, viewId?: TProfileViews) => {
      if (!workspaceSlug || !userId || !viewId || !allowed) return undefined;
      return issues.selectIssues(workspaceSlug, userId, options, viewId);
    },
    [issues.selectIssues, workspaceSlug, userId, allowed]
  );
  const fetchNextIssues = useCallback(
    async (groupId?: string) => {
      if (!workspaceSlug || !userId || !allowed) return;
      return issues.fetchNextIssues(workspaceSlug, userId, groupId);
    },
    [issues.fetchNextIssues, workspaceSlug, userId, allowed]
  );

  const createIssue = useCallback(
    async (projectId: string | undefined | null, data: IssueCreate) => {
      if (!workspaceSlug || !projectId) return;
      return await issues.createIssue(workspaceSlug, projectId, data);
    },
    [issues.createIssue, workspaceSlug]
  );
  const updateIssue = useCallback(
    async (projectId: string | undefined | null, issueId: string, change: IssueChange) => {
      if (!workspaceSlug || !projectId) return;
      return await issues.updateIssue(workspaceSlug, projectId, issueId, change);
    },
    [issues.updateIssue, workspaceSlug]
  );
  const dropIssue = useCallback(
    async (targetProject: string, issueId: string, makeChange: (held: Issue) => IssueChange, drop: IssueDrop) => {
      if (!workspaceSlug) return;
      await issues.dropIssue(workspaceSlug, targetProject, issueId, makeChange, drop);
    },
    [issues, workspaceSlug]
  );
  const removeIssue = useCallback(
    async (projectId: string | undefined | null, issueId: string) => {
      if (!workspaceSlug || !projectId) return;
      return await issues.removeIssue(workspaceSlug, projectId, issueId);
    },
    [issues.removeIssue, workspaceSlug]
  );
  const archiveIssue = useCallback(
    async (projectId: string | undefined | null, issueId: string) => {
      if (!workspaceSlug || !projectId) return;
      return await issues.archiveIssue(workspaceSlug, projectId, issueId);
    },
    [issues.archiveIssue, workspaceSlug]
  );

  const updateFilters = useCallback(
    async (projectId: string, filterType: TSupportedFilterTypeForUpdate, filters: TSupportedFilterForUpdate) => {
      if (!userId || !workspaceSlug) return;
      return await issuesFilter.updateFilters(workspaceSlug, projectId, filterType, filters, userId);
    },
    [issuesFilter.updateFilters, userId, workspaceSlug]
  );

  return useMemo(
    () => ({
      selectIssues,
      fetchNextIssues,
      createIssue,
      createIssueAsGiven: createIssue,
      updateIssue,
      removeIssue,
      archiveIssue,
      dropIssue,
      updateFilters,
    }),
    [selectIssues, fetchNextIssues, createIssue, updateIssue, removeIssue, archiveIssue, dropIssue, updateFilters]
  );
};

const useArchivedIssueActions = () => {
  // router
  const { workspaceSlug, projectId: routeProjectId } = useParams();
  // store hooks
  const { issues, issuesFilter } = useIssues(EIssuesStoreType.ARCHIVED);
  const permission = useUserPermissions();
  const role =
    workspaceSlug && routeProjectId
      ? permission.getProjectRoleByWorkspaceSlugAndProjectId(workspaceSlug, routeProjectId)
      : undefined;
  const allowed = role === EUserPermissions.ADMIN || role === EUserPermissions.MEMBER;

  const selectIssues = useCallback(
    (options: IssueListOptions) => {
      if (!workspaceSlug || !routeProjectId || !allowed) return undefined;
      return issues.selectIssues(workspaceSlug, routeProjectId, options);
    },
    [issues.selectIssues, workspaceSlug, routeProjectId, allowed]
  );
  const fetchNextIssues = useCallback(
    async (groupId?: string, subGroupId?: string) => {
      if (!workspaceSlug || !routeProjectId || !allowed) return;
      return issues.fetchNextIssues(workspaceSlug, routeProjectId, groupId, subGroupId);
    },
    [issues.fetchNextIssues, workspaceSlug, routeProjectId, allowed]
  );

  const removeIssue = useCallback(
    async (projectId: string | undefined | null, issueId: string) => {
      if (!workspaceSlug || !projectId) return;
      return await issues.removeIssue(workspaceSlug, projectId, issueId);
    },
    [issues.removeIssue, workspaceSlug]
  );
  const restoreIssue = useCallback(
    async (projectId: string | undefined | null, issueId: string) => {
      if (!workspaceSlug || !projectId) return;
      return await issues.restoreIssue(workspaceSlug, projectId, issueId);
    },
    [issues.restoreIssue, workspaceSlug]
  );

  const updateFilters = useCallback(
    async (projectId: string, filterType: TSupportedFilterTypeForUpdate, filters: TSupportedFilterForUpdate) => {
      if (!workspaceSlug) return;
      return await issuesFilter.updateFilters(workspaceSlug, projectId, filterType, filters);
    },
    [issuesFilter.updateFilters, workspaceSlug]
  );

  return useMemo(
    () => ({
      selectIssues,
      fetchNextIssues,
      removeIssue,
      restoreIssue,
      updateFilters,
    }),
    [selectIssues, fetchNextIssues, removeIssue, restoreIssue, updateFilters]
  );
};
