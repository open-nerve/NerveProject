/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { EIssueLayoutTypes, EIssuesStoreType } from "@nerve/types";
import { getComputedDisplayFilters } from "@nerve/utils";
import { toFilterExpression, toProjectFilters } from "@/lib/issue-list/issue-filters";
import { LocalPreferencesFilter } from "../helpers/local-preferences-filter.store";
import type { IIssueRootStore } from "../root.store";

/** The preferences of the projects' archives, by the project: a list, the sub-work items in it unless turned off. */
export class ArchivedIssuesFilter extends LocalPreferencesFilter {
  constructor(root: IIssueRootStore) {
    super(root, {
      type: EIssuesStoreType.ARCHIVED,
      filters: (expression) => toFilterExpression(toProjectFilters(expression)),
      display: (display) =>
        getComputedDisplayFilters({
          ...display,
          sub_issue: display.sub_issue ?? true,
          layout: EIssueLayoutTypes.LIST,
          sub_group_by: null,
        }),
      reread: (slug, projectID) => root.archivedIssues.fetchIssuesWithExistingPagination(slug, projectID),
    });
  }
}
