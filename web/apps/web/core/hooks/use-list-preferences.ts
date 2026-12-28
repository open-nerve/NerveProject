/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useCallback } from "react";
import type { TSupportedFilterTypeForUpdate } from "@nerve/constants";
import type { TListPageType, TSupportedFilterForUpdate, TWorkItemFilterExpression } from "@nerve/types";
import { useIssues } from "./store/use-issues";
import { preferencesIDOf } from "./list-pages";
import { useListPreferencesFollow } from "./use-list-preferences-follow";
import { usePageAddress } from "./use-page-address";

/**
 * The changes of the preferences of the page in the route, whatever project their caller is of: its display's, by their
 * kind, and its filters'. Each is followed (useListPreferencesFollow): the page's list is read again when what it asks
 * for changed, and a refusal is said.
 */
export function useListPreferences(type: TListPageType) {
  const { issuesFilter } = useIssues(type);
  const address = usePageAddress();
  const follow = useListPreferencesFollow(type);
  const { workspaceSlug } = address;
  const id = preferencesIDOf(type, address);

  const updateFilters = useCallback(
    async (filterType: TSupportedFilterTypeForUpdate, change: TSupportedFilterForUpdate): Promise<void> => {
      if (!workspaceSlug || !id) return;
      await follow(workspaceSlug, id, () => issuesFilter.updateFilters(workspaceSlug, id, filterType, change));
    },
    [issuesFilter, workspaceSlug, id, follow]
  );
  const updateFilterExpression = useCallback(
    (expression: TWorkItemFilterExpression): void => {
      if (!workspaceSlug || !id) return;
      void follow(workspaceSlug, id, () => issuesFilter.updateFilterExpression(workspaceSlug, id, expression));
    },
    [issuesFilter, workspaceSlug, id, follow]
  );
  return { updateFilters, updateFilterExpression };
}
