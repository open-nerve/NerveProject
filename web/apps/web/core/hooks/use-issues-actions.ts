/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useMemo } from "react";
import type { TSupportedFilterTypeForUpdate } from "@nerve/constants";
import type { TListPageType, TProfileViews, TSupportedFilterForUpdate } from "@nerve/types";
import { EIssuesStoreType } from "@nerve/types";
import type { IssueListOptions } from "@/lib/issue-list/issue-filters";
import type { PagedGroups } from "@/lib/issue-list/paged-groups";
import type { IssueListBinding } from "@/store/issue/helpers/issue-list-binding";
import { useUserPermissions } from "./store/user";
import { LIST_PAGES, listPageOf, mayReadList } from "./list-pages";
import { useListPage } from "./use-list-page";
import { useListPreferences } from "./use-list-preferences";
import { useListWrites, type GivenWrites } from "./use-list-writes";

type ListReads = {
  /** Makes the page's list the one its store shows, and gives it; none where the caller may not read it. */
  selectIssues: (options: IssueListOptions, viewId?: TProfileViews) => IssueListBinding | undefined;
  fetchNextIssues: (groupId?: string, subGroupId?: string) => Promise<PagedGroups | undefined>;
};
/** The commands of a list page. */
export interface IssueActions extends ListReads, GivenWrites {
  updateFilters: (filterType: TSupportedFilterTypeForUpdate, filters: TSupportedFilterForUpdate) => Promise<void>;
}

/** The reads of the list of the page in the route: for whom its list opens (mayReadList). */
function useListReads(type: TListPageType): ListReads {
  const { issues, page, address } = useListPage(type);
  const { workspaceSlug } = address;
  const allowed = mayReadList(type, useUserPermissions(), address);
  return useMemo(
    () => ({
      selectIssues: (options, view) => {
        const shown = LIST_PAGES[type].page(address, view);
        return workspaceSlug && shown !== undefined && allowed
          ? issues.selectIssues(workspaceSlug, shown, options)
          : undefined;
      },
      fetchNextIssues: async (group, subgroup) =>
        workspaceSlug && page !== undefined && allowed
          ? issues.fetchNextIssues(workspaceSlug, page, group, subgroup)
          : undefined,
    }),
    [type, issues, page, address, workspaceSlug, allowed]
  );
}

/** The commands of the list page in the route: its reads, the writes it gives and the changes of its preferences. */
export function useIssuesActions(storeType: EIssuesStoreType): IssueActions;
export function useIssuesActions(storeType: EIssuesStoreType | undefined): IssueActions | undefined;
export function useIssuesActions(storeType: EIssuesStoreType | undefined): IssueActions | undefined {
  const type = listPageOf(storeType ?? EIssuesStoreType.DEFAULT);
  const reads = useListReads(type);
  const writes = useListWrites(type);
  const { updateFilters } = useListPreferences(type);
  const actions = useMemo(() => ({ ...reads, ...writes, updateFilters }), [reads, writes, updateFilters]);
  return storeType === undefined ? undefined : actions;
}
