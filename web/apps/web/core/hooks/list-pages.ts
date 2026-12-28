/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { EIssuesStoreType, type TListPageType, type TProfileViews } from "@nerve/types";
import { allows, type ProjectAction, type WorkspaceAction } from "@/lib/permissions";
import { workspacePageId } from "@/lib/views/page-id";
import type { IUserPermissionStore } from "@/store/user/permissions.store";
import type { TStoreIssues } from "./store/use-issues";

/** The route's params that name a list page. */
type PageParam = "projectId" | "cycleId" | "moduleId" | "viewId" | "globalViewId" | "userId";
export type PageAddress = Readonly<Partial<Record<"workspaceSlug" | PageParam, string>>>;

/** What the rows of a list page and its ways in do, beside the removal of a work item, which each page's do. */
export type ListWrite =
  | "createIssue"
  | "updateIssue"
  | "archiveIssue"
  | "restoreIssue"
  /** A row dragged to another group, or another place in its own. */
  | "dropIssue"
  /** Existing work items of the page's project put on it: in its cycle or module, on a calendar's day. */
  | "addIssuesToView"
  /** A row taken out of the page's cycle or module. */
  | "removeIssueFromView";

type ListPage<Page> = {
  /** The param that names the page. */
  param: PageParam;
  /** Where its preferences are kept, and by what id where not by the param's value itself. */
  preferences: { keptBy: "nerve" | "browser"; id?: (workspaceSlug: string, value: string) => string };
  /** The page as its store's lists take it; none until its address names the whole of it. */
  page: (address: PageAddress, view?: TProfileViews) => Page | undefined;
  /** What it lists the work items of, whose role opens the list: any there, or one that nerve allows the action. */
  opens: { by: "project"; action?: ProjectAction } | { by: "workspace"; action?: WorkspaceAction };
  gives: Record<ListWrite, boolean>;
};
/** The page that the lists of the type take. */
type PageOf<T extends TListPageType> = Parameters<TStoreIssues[T]["issues"]["selectIssues"]>[1];

const PROJECT_WRITES: Record<ListWrite, boolean> = {
  createIssue: true,
  updateIssue: true,
  archiveIssue: true,
  restoreIssue: false,
  dropIssue: true,
  addIssuesToView: true,
  removeIssueFromView: false,
};
const inProject = ({ projectId }: PageAddress) => projectId;

/**
 * Every kind of page that lists work items: how its address names it, who reads its list and what is done from it. A
 * kind added to EIssuesStoreType is a row here, one of its store (hooks/store/use-issues.ts) and one of its options
 * (ISSUE_STORE_TO_FILTERS_MAP), or it does not compile. The first whose param an address has is the page's
 * (useIssueStoreType): a cycle's page has its project's too, and an archive is named by its project alone, so its page
 * says that it is one (IssuesStoreContext).
 */
export const LIST_PAGES: { [T in TListPageType]: ListPage<PageOf<T>> } = {
  [EIssuesStoreType.CYCLE]: {
    param: "cycleId",
    preferences: { keptBy: "nerve" },
    page: ({ projectId, cycleId }) => (projectId && cycleId ? { projectID: projectId, entityID: cycleId } : undefined),
    opens: { by: "project" },
    gives: { ...PROJECT_WRITES, removeIssueFromView: true },
  },
  [EIssuesStoreType.MODULE]: {
    param: "moduleId",
    preferences: { keptBy: "nerve" },
    page: ({ projectId, moduleId }) =>
      projectId && moduleId ? { projectID: projectId, entityID: moduleId } : undefined,
    opens: { by: "project" },
    gives: { ...PROJECT_WRITES, removeIssueFromView: true },
  },
  // its project's work items under its draft of the view (P6a spec 2.5)
  [EIssuesStoreType.PROJECT_VIEW]: {
    param: "viewId",
    preferences: { keptBy: "nerve" },
    page: ({ projectId, viewId }) => (projectId && viewId ? { projectID: projectId, viewID: viewId } : undefined),
    opens: { by: "project" },
    gives: PROJECT_WRITES,
  },
  // the workspace's work items, of no one project, for any role of it; a table alone, which has no day to add to and
  // no drag (M7/P6b spec 2.3)
  [EIssuesStoreType.GLOBAL]: {
    param: "globalViewId",
    preferences: { keptBy: "nerve", id: workspacePageId },
    page: ({ globalViewId }) => globalViewId,
    opens: { by: "workspace" },
    gives: { ...PROJECT_WRITES, dropIssue: false, addIssuesToView: false },
  },
  [EIssuesStoreType.PROFILE]: {
    param: "userId",
    preferences: { keptBy: "browser" },
    page: ({ userId }, view) => (userId ? { userID: userId, view } : undefined),
    opens: { by: "workspace", action: "member_issue.list" },
    gives: { ...PROJECT_WRITES, addIssuesToView: false },
  },
  [EIssuesStoreType.PROJECT]: {
    param: "projectId",
    preferences: { keptBy: "nerve" },
    page: inProject,
    opens: { by: "project" },
    gives: PROJECT_WRITES,
  },
  [EIssuesStoreType.ARCHIVED]: {
    param: "projectId",
    preferences: { keptBy: "browser" },
    page: inProject,
    opens: { by: "project", action: "issue.archive" },
    gives: {
      createIssue: false,
      updateIssue: false,
      archiveIssue: false,
      restoreIssue: true,
      dropIssue: false,
      addIssuesToView: false,
      removeIssueFromView: false,
    },
  },
};

export const LIST_PAGE_TYPES = Object.keys(LIST_PAGES) as TListPageType[];
const isListPageType = (type: EIssuesStoreType): type is TListPageType => Object.hasOwn(LIST_PAGES, type);
/** The list page whose commands a page's are: its own, or its project's on a page of no list; the drafts have others. */
export function listPageOf(type: EIssuesStoreType): TListPageType {
  if (type === EIssuesStoreType.DEFAULT) return EIssuesStoreType.PROJECT;
  if (!isListPageType(type)) throw new Error(`Unsupported issue store: ${type}`);
  return type;
}

/** Whether the page lists the work items of a workspace, of no one project of it. */
export const isWorkspaceLevel = (type: TListPageType) => LIST_PAGES[type].opens.by === "workspace";

/** The id that the page's preferences are kept by; none until its address names it. */
export function preferencesIDOf(type: TListPageType, address: PageAddress): string | undefined {
  const { param, preferences } = LIST_PAGES[type];
  const value = address[param];
  if (!preferences.id || !value) return value;
  return address.workspaceSlug && preferences.id(address.workspaceSlug, value);
}

type Permissions = Pick<
  IUserPermissionStore,
  "getWorkspaceRoleByWorkspaceSlug" | "getProjectRoleByWorkspaceSlugAndProjectId"
>;
/** Whether the user's role opens the list of the page at the address. */
export function mayReadList(type: TListPageType, permission: Permissions, address: PageAddress): boolean {
  const { by, action } = LIST_PAGES[type].opens;
  const { workspaceSlug, projectId } = address;
  if (!workspaceSlug) return false;
  const role =
    by === "workspace"
      ? permission.getWorkspaceRoleByWorkspaceSlug(workspaceSlug)
      : permission.getProjectRoleByWorkspaceSlugAndProjectId(workspaceSlug, projectId);
  return action ? allows(action, role) : role !== undefined;
}
