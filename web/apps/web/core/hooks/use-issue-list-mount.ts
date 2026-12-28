/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useParams } from "react-router";
import { EIssuesStoreType, type TListPageType, type TProfileViews } from "@nerve/types";
import { useUserPermissions } from "@/hooks/store/user";
import { toWorkspaceFilters, type IssueListOptions } from "@/lib/issue-list/issue-filters";
import type { IssueRootStore } from "@/store/issue/root.store";
import { LIST_PAGES, mayReadList, preferencesIDOf, type PageAddress } from "./list-pages";
import { issueStoresOf } from "./store/use-issues";
import type { IssueActions } from "./use-issues-actions";
import { useListRead } from "./use-list-read";

/**
 * A mounted layout's list belongs to its session, scope, page, view and query: shown and read as useListRead has it,
 * for whom it opens (mayReadList), once the route names the page.
 */
export function useIssueListMount(
  type: TListPageType,
  root: IssueRootStore,
  selectIssues: IssueActions["selectIssues"],
  options: IssueListOptions | undefined,
  viewId?: TProfileViews,
  variant = ""
) {
  const address: PageAddress = useParams();
  const { workspaceSlug, projectId } = address;
  const allowed = mayReadList(type, useUserPermissions(), address);
  const { param, opens } = LIST_PAGES[type];
  // the projects whose permissions it goes by: the page's own, or, of a workspace's, those its filters name
  let projects: (string | undefined)[] = [projectId];
  if (opens.by === "workspace") {
    const id = preferencesIDOf(type, address);
    const filters = id ? issueStoresOf(root, type).issuesFilter.getIssueFilters(id, workspaceSlug) : undefined;
    projects = toWorkspaceFilters(filters?.richFilters ?? {}).project_id ?? [];
  }
  const workspaceID = workspaceSlug ? root.rootStore.workspaceRoot.getWorkspaceBySlug(workspaceSlug)?.id : undefined;
  const profile = type === EIssuesStoreType.PROFILE;
  const identity = root.permissionReads.identity(
    workspaceID,
    projects.filter((id) => id !== undefined),
    profile
  );
  const key =
    options && allowed && (!profile || viewId)
      ? ([
          "ISSUE_LIST",
          type,
          workspaceSlug,
          opens.by === "project" ? projectId : "",
          address[param],
          viewId ?? "",
          variant,
          identity,
          JSON.stringify(options),
        ] as const)
      : null;
  useListRead(root, key, () => selectIssues(options!, viewId));
}
