/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { toWorkspaceFilters, workspaceListQuery, type IssueListOptions } from "@/lib/issue-list/issue-filters";
import type { WorkspaceIssueQuery } from "@/lib/issue-list/queries";
import { ownTerm, workspacePageId } from "@/lib/views/page-id";
import type { IssueListScope } from "../helpers/issue-list-read";
import { ListPageIssues } from "../helpers/list-page-issues.store";
import type { GlobalIssuesFilter } from "./filter.store";

/**
 * A workspace's view's page's list (M7/P6b spec 2.3, R1), by the view: the workspace's list, of the projects the caller
 * is a member of, under the page's preferences, flat; a default view's own term last in its query (§2.5, R4). Any role
 * of the workspace reads it (issue-list-read.ts). A row is changed in place, in its own project; nothing is created
 * from the page's table.
 */
export class GlobalIssues extends ListPageIssues<string, GlobalIssuesFilter, WorkspaceIssueQuery> {
  readonly viewFlags = { enableQuickAdd: false, enableIssueCreation: false, enableInlineEditing: true };

  protected override preferenceQuery(slug: string, viewID: string): WorkspaceIssueQuery {
    const filters = this.issueFilterStore.getIssueFilters(workspacePageId(slug, viewID));
    return {
      ...workspaceListQuery(toWorkspaceFilters(filters?.richFilters ?? {}), filters?.displayFilters),
      ...ownTerm(viewID),
    };
  }
  protected override scopeOf(
    workspaceSlug: string,
    _viewID: string,
    preferences: WorkspaceIssueQuery,
    { limit }: IssueListOptions
  ): IssueListScope | undefined {
    const workspaceID = this.rootIssueStore.rootStore.workspaceRoot.getWorkspaceBySlug(workspaceSlug)?.id;
    if (!workspaceID) return undefined;
    return { scope: "workspace", workspaceSlug, workspaceID, query: { ...preferences, limit } };
  }
  /** Its views' lists are not told apart: the page's preferences' query is (isPreferenceQueryCurrent). */
  protected override isOf(scope: IssueListScope): boolean {
    return scope.scope === "workspace";
  }
}
