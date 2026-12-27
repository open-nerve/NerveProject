/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { TProfileViews } from "@nerve/types";
import { memberListQuery, toMemberFilters, type IssueListOptions } from "@/lib/issue-list/issue-filters";
import type { MemberIssueQuery } from "@/lib/issue-list/queries";
import type { IssueListScope } from "../helpers/issue-list-read";
import { ListPageIssues } from "../helpers/list-page-issues.store";
import type { ProfileIssuesFilter } from "./filter.store";

/**
 * One of a person's pages: the work items assigned to him, those he created, or those he follows; the one shown, where
 * it is not said which.
 */
export type ProfilePage = Readonly<{ userID: string; view?: TProfileViews }>;

/** The lists of the persons' pages: a person's three go by one set of preferences. */
export class ProfileIssues extends ListPageIssues<ProfilePage, ProfileIssuesFilter, MemberIssueQuery> {
  /** Which of a person's pages is shown. */
  get currentView(): TProfileViews {
    const scope = this.currentList?.scope;
    return scope?.scope === "member" ? scope.query.relation : "assigned";
  }
  get viewFlags() {
    return { enableQuickAdd: false, enableIssueCreation: this.currentView !== "subscribed", enableInlineEditing: true };
  }
  protected override preferenceQuery(slug: string, { userID, view = this.currentView }: ProfilePage): MemberIssueQuery {
    const filters = this.issueFilterStore.getIssueFilters(userID, slug);
    return memberListQuery(toMemberFilters(filters?.richFilters ?? {}), filters?.displayFilters, view);
  }
  protected override scopeOf(
    workspaceSlug: string,
    { userID }: ProfilePage,
    preferences: MemberIssueQuery,
    { limit }: IssueListOptions
  ): IssueListScope | undefined {
    const workspaceID = this.rootIssueStore.rootStore.workspaceRoot.getWorkspaceBySlug(workspaceSlug)?.id;
    if (!workspaceID) return undefined;
    return { scope: "member", workspaceSlug, workspaceID, userID, query: { ...preferences, limit } };
  }
  protected override isOf(scope: IssueListScope, { userID }: ProfilePage): boolean {
    return scope.scope === "member" && scope.userID === userID;
  }
}
