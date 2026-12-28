/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { comparer } from "mobx";
import type { IIssueFilters } from "@nerve/types";
import {
  intersectTargetDates,
  projectListQuery,
  toProjectFilters,
  type IssueListOptions,
} from "@/lib/issue-list/issue-filters";
import type { ProjectIssueQuery } from "@/lib/issue-list/queries";
import type { IssueListScope } from "./issue-list-read";
import { ListPageIssues } from "./list-page-issues.store";

/** What a page of one project lists of it: the preferences it goes by, and the terms that are the page's own. */
type ProjectPage = { projectID: string; preferencesID: string; terms?: ProjectIssueQuery };

/**
 * The list pages of one project (P5b spec 2.1, R1): its own, a cycle's, a module's, a view's, its archive's. Each is
 * the project's list under the page's preferences, with the page's terms, which no option of a layout replaces.
 */
export abstract class ProjectPageIssues<
  Page,
  TFilter extends { getIssueFilters(id: string, slug: string): IIssueFilters | undefined },
> extends ListPageIssues<Page, TFilter, ProjectIssueQuery> {
  viewFlags = { enableQuickAdd: true, enableIssueCreation: true, enableInlineEditing: true };

  protected abstract projectPage(page: Page): ProjectPage;

  protected override preferenceQuery(slug: string, page: Page): ProjectIssueQuery {
    const filters = this.issueFilterStore.getIssueFilters(this.projectPage(page).preferencesID, slug);
    return projectListQuery(toProjectFilters(filters?.richFilters ?? {}), filters?.displayFilters);
  }

  protected override scopeOf(
    slug: string,
    page: Page,
    preferences: ProjectIssueQuery,
    options: IssueListOptions
  ): IssueListScope {
    const { projectID, terms } = this.projectPage(page);
    const { target_date, empty } = intersectTargetDates(preferences.target_date, options.query?.target_date);
    return {
      ...this.rootIssueStore.scope(slug, projectID),
      scope: "project",
      query: { ...preferences, limit: options.limit, ...options.query, ...terms, target_date },
      empty,
    };
  }

  protected override isOf(scope: IssueListScope, page: Page): boolean {
    const { projectID, terms = {} } = this.projectPage(page);
    if (scope.scope !== "project" || scope.projectID !== projectID) return false;
    const query: Partial<Record<string, unknown>> = scope.query;
    return Object.entries(terms).every(([word, value]) => comparer.structural(query[word], value));
  }
}
