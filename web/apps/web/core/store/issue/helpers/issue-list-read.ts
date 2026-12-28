/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { SessionChangedError } from "@/lib/auth/token-manager";
import { decodePage, type PageAnswer, type Boundary } from "@/lib/issue-list/paged-groups";
import { confirmGroups } from "@/lib/issue-list/paged-groups.changes";
import { pagePartKey, type PagePart } from "@/lib/issue-list/paged-groups.refs";
import { rowParts } from "@/lib/issue-list/paged-groups.counters";
import { allows, type Role } from "@/lib/permissions";
import type { IIssueRootStore } from "../root.store";
import type { IssueListBinding } from "./issue-list-binding";

export type IssueListScope =
  | {
      scope: "project";
      /** Proven empty date intersection; never a server query term or read answer. */
      empty?: boolean;
      workspaceSlug: string;
      workspaceID: string;
      projectID: string;
      query: import("@/lib/issue-list/queries").ProjectIssueQuery;
    }
  | {
      scope: "member";
      workspaceSlug: string;
      workspaceID: string;
      userID: string;
      query: import("@/lib/issue-list/queries").MemberIssueQuery;
    }
  | {
      /** The workspace's list (M7/P6b spec 2.3, R1): the work items of the projects the caller is a member of; flat. */
      scope: "workspace";
      workspaceSlug: string;
      workspaceID: string;
      query: import("@/lib/issue-list/queries").WorkspaceIssueQuery;
    };

export type ReadRequest = Readonly<{
  part: PagePart | null;
  first: boolean;
  cursor: string | null;
  lower: Boundary | null;
  /** How many rows of each group to ask for, where it is not the list's own page. */
  limit?: number;
}>;

/** The user's role in the scope now; undefined without one, or when the slug no longer names the scope's workspace. */
export function scopeRole(root: IIssueRootStore, scope: IssueListScope): Role | undefined {
  const stores = root.rootStore;
  if (stores.workspaceRoot.getWorkspaceBySlug(scope.workspaceSlug)?.id !== scope.workspaceID) return undefined;
  const permission = stores.user.permission;
  return scope.scope === "project"
    ? permission.getProjectRoleByWorkspaceSlugAndProjectId(scope.workspaceSlug, scope.projectID)
    : permission.getWorkspaceRoleByWorkspaceSlug(scope.workspaceSlug);
}

/**
 * Archived and member lists need a member or an admin; any role reads a project's open list, and the workspace's list
 * (its guests too, M7/P6b spec 2.3).
 */
export function allowsRole(scope: IssueListScope, role: Role | undefined): boolean {
  if (scope.scope === "member") return allows("member_issue.list", role);
  return scope.scope === "project" && scope.query.archived === true
    ? allows("issue.archive", role)
    : role !== undefined;
}

/**
 * nerve may have given the page before a change of a work item of its projects: a read of the item, begun since, has
 * yet to end or could not say what it is. The page is not taken; one asked for now would be.
 */
export class PageOvertaken extends Error {}

/**
 * One page of the list, checked against its scope, the session and the directories before any row is published.
 * The page is numbered when it is decoded, one more than the last of the list's was, so that a later answer has a
 * greater number.
 */
export async function readPage(
  list: IssueListBinding,
  request: ReadRequest,
  sources: { last: number }
): Promise<PageAnswer> {
  const askedAfter = sources.last;
  const role = scopeRole(list.root, list.scope);
  if (!allowsRole(list.scope, role)) throw new SessionChangedError();
  const currentScope = () => scopeRole(list.root, list.scope) === role && allowsRole(list.scope, role);
  const { part, first, cursor, lower } = request;
  const token = list.root.captureRead(list.scope.scope === "member");
  const limit = request.limit === undefined ? {} : { limit: request.limit };
  const query = {
    ...list.scope.query,
    ...limit,
    ...(part
      ? {
          ...(list.scope.query.group_by ? { group_key: part.group } : {}),
          ...(part.subgroup === undefined ? {} : { sub_group_key: part.subgroup }),
          ...(!first && cursor ? { cursor } : {}),
        }
      : {}),
  };
  const scope = list.scope;
  const page =
    scope.scope === "project"
      ? await list.root.listApi.listProject(scope.projectID, query)
      : scope.scope === "member"
        ? await list.root.listApi.listMember(scope.workspaceSlug, scope.userID, {
            ...query,
            relation: scope.query.relation,
          })
        : // flat: a later page names its cursor alone
          await list.root.listApi.listWorkspace(scope.workspaceSlug, {
            ...scope.query,
            ...limit,
            ...(part && !first && cursor ? { cursor } : {}),
          });
  const projects = list.scope.scope === "project" ? [list.scope.projectID] : (list.scope.query.project_id ?? []);
  if (!currentScope() || !list.root.isReadCurrent(token, projects, list.scope.workspaceID))
    throw new SessionChangedError();
  const issues = page.groups
    ? page.groups.flatMap((group) =>
        group.subgroups ? group.subgroups.flatMap((cell) => cell.data) : (group.data ?? [])
      )
    : (page.data ?? []);
  if (
    issues.some(
      (issue) =>
        issue.workspace_id !== list.scope.workspaceID ||
        (list.scope.scope === "project" && issue.project_id !== list.scope.projectID) ||
        (list.scope.scope !== "project" &&
          !!list.scope.query.project_id?.length &&
          !list.scope.query.project_id.includes(issue.project_id))
    )
  )
    throw new Error("Issue page does not match its scope");
  const returnedProjects = [...new Set(issues.map((issue) => issue.project_id))];
  const returnedCurrent = () =>
    !returnedProjects.length || list.root.isReadCurrent(token, returnedProjects, list.scope.workspaceID);
  if (!returnedCurrent()) throw new SessionChangedError();
  const projectStore = list.root.rootStore.projectRoot.project;
  await Promise.all(
    returnedProjects.map(async (projectID) => {
      if (!projectStore.getProjectById(projectID)) await projectStore.fetchProject(projectID);
    })
  );
  if (!returnedCurrent() || !currentScope() || !list.root.isReadCurrent(token, projects, list.scope.workspaceID))
    throw new SessionChangedError();
  if (issues.some((issue) => !list.root.canSeeIssue(issue)))
    throw new Error("Required issue project permission is unavailable");
  await list.prepareCatalog(issues);
  if (!returnedCurrent() || !currentScope() || !list.root.isReadCurrent(token, projects, list.scope.workspaceID))
    throw new SessionChangedError();
  // What a read of the whole empties where nerve's answer leaves it out.
  const known = part ? undefined : list.reconciled.value;
  let answer = decodePage(
    page,
    {
      sourceID: ++sources.last,
      askedAfter,
      part: list.scope.query.group_by ? part : null,
      first,
      rowParts: known ? rowParts(known) : [],
      resetCounters: [...(known?.subgroupTotals?.keys() ?? [])].map((subgroup) => ({ kind: "subgroup", subgroup })),
      ranges: new Map(part ? [[pagePartKey(part), { lower, upper: null, complete: false }]] : []),
    },
    list.context
  );
  // Decode every row before touching canonical; malformed trailing rows cannot partially publish a page.
  if (list.root.verification.blocksPage(list, token)) throw new PageOvertaken();
  list.root.acceptListIssues(issues, token, { list, part });
  for (const issue of issues)
    if (list.root.issues.held(issue.id) === null)
      answer = {
        ...confirmGroups(answer, { id: issue.id, beforeSnapshot: { kind: "known", issue }, after: null }, list.context)
          .value,
        read: answer.read,
      };
  return answer;
}
