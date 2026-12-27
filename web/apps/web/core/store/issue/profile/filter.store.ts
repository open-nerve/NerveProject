/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { IIssueDisplayFilterOptions } from "@nerve/types";
import { EIssueLayoutTypes, EIssuesStoreType } from "@nerve/types";
import { getComputedDisplayFilters } from "@nerve/utils";
import { toFilterExpression, toMemberFilters } from "@/lib/issue-list/issue-filters";
import { LocalPreferencesFilter } from "../helpers/local-preferences-filter.store";
import type { IIssueRootStore } from "../root.store";

/** A list or a board, of the groups that a person's work items take: those of many projects have in common. */
function profileDisplay(display: IIssueDisplayFilterOptions): IIssueDisplayFilterOptions {
  const { group_by: group, ...rest } = getComputedDisplayFilters(display);
  const board = rest.layout === EIssueLayoutTypes.KANBAN;
  const taken = group === "project" || group === "state_detail.group" || group === "priority" || group === "labels";
  return {
    ...rest,
    layout: board ? EIssueLayoutTypes.KANBAN : EIssueLayoutTypes.LIST,
    group_by: taken ? group : board ? "priority" : null,
    sub_group_by: null,
  };
}

/** The preferences of the persons' pages, by the person; his three share them. */
export class ProfileIssuesFilter extends LocalPreferencesFilter {
  constructor(root: IIssueRootStore) {
    super(root, {
      type: EIssuesStoreType.PROFILE,
      filters: (expression) => toFilterExpression(toMemberFilters(expression)),
      display: profileDisplay,
      reread: (slug, userID) =>
        root.profileIssues.fetchIssuesWithExistingPagination(slug, { userID, view: root.profileIssues.currentView }),
    });
  }
}
