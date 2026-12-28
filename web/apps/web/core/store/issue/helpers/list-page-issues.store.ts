/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { IssueListOptions } from "@/lib/issue-list/issue-filters";
import type { PagedGroups } from "@/lib/issue-list/paged-groups";
import { BaseIssuesStore } from "./base-issues.store";
import type { IssueListBinding } from "./issue-list-binding";
import type { IssueListScope } from "./issue-list-read";

/**
 * The lists of one kind of page, each read under its page's preferences: how one is selected, read, read on and read
 * again, whatever page it is. A kind says what a page's list asks for and which lists are its. The page passes its
 * workspace and itself on each call; nothing follows the route.
 */
export abstract class ListPageIssues<
  Page,
  TFilter,
  TQuery extends IssueListScope["query"],
> extends BaseIssuesStore<TFilter> {
  /** The page's preferences that its list was last selected under. */
  private selectedPreferences: string | undefined;

  /** What the page's preferences, as they are now, ask of its list. */
  protected abstract preferenceQuery(slug: string, page: Page): TQuery;
  /** The page's list under them; none in a workspace the store does not give. */
  protected abstract scopeOf(
    slug: string,
    page: Page,
    preferences: TQuery,
    options: IssueListOptions
  ): IssueListScope | undefined;
  /** Whether a list of the page's workspace is the page's. */
  protected abstract isOf(scope: IssueListScope, page: Page): boolean;

  /** The current list while it is the page's: until the page's is selected it may be another's. */
  private pageList(slug: string, page: Page): IssueListBinding | undefined {
    const list = this.currentList;
    return list?.scope.workspaceSlug === slug && this.isOf(list.scope, page) ? list : undefined;
  }

  /** Whether the current list is the page's, last selected under its preferences as they are now, paging aside. */
  isPreferenceQueryCurrent(slug: string, page: Page): boolean {
    return !!this.pageList(slug, page) && this.selectedPreferences === JSON.stringify(this.preferenceQuery(slug, page));
  }

  /** The page's work items as nerve counts them, grouped or not, while the current list is the page's. */
  pageTotal(slug: string, page: Page): number | undefined {
    return this.pageList(slug, page)?.total;
  }

  /** Makes the page's list, under its preferences as they are now, the current one. */
  selectIssues = (slug: string, page: Page, options: IssueListOptions): IssueListBinding | undefined => {
    const preferences = this.preferenceQuery(slug, page);
    const scope = this.scopeOf(slug, page, preferences, options);
    if (!scope) return undefined;
    this.selectedPreferences = JSON.stringify(preferences);
    return this.select(scope, options);
  };
  fetchIssues = (slug: string, page: Page, options: IssueListOptions): Promise<PagedGroups | undefined> =>
    this.selectIssues(slug, page, options)?.fetchFirst() ?? Promise.resolve(undefined);
  fetchNextIssues = (slug: string, page: Page, group?: string, subgroup?: string): Promise<PagedGroups | undefined> =>
    this.pageList(slug, page)?.fetchNext(group, subgroup) ?? Promise.resolve(undefined);
  /** The page's list read again under its preferences as they are now, by as much as the layout last asked for. */
  fetchIssuesWithExistingPagination = (slug: string, page: Page): Promise<PagedGroups | undefined> =>
    this.options ? this.fetchIssues(slug, page, this.options) : Promise.resolve(undefined);
}
