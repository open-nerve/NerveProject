/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useContext } from "react";
import { useTranslation } from "@nerve/i18n";
import { getGroupByColumns } from "@/components/issues/issue-layouts/group-columns";
import { StoreContext } from "@/hooks/store/store-context";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";

/** The groups of the sub-work items shown under a work item, and the work items of each. Only a detail's own has several. */
export function useSubIssueGroups(scope: {
  workspaceSlug: string;
  projectId: string;
  parentIssueId: string;
  rootIssueId: string;
}) {
  const { workspaceSlug, projectId, parentIssueId, rootIssueId } = scope;
  const { t } = useTranslation();
  const stores = useContext(StoreContext);
  const {
    subIssues: {
      subIssuesByIssueId,
      filters: { getSubIssueFilters, getGroupedSubWorkItems },
    },
  } = useIssueDetail();
  const isRootLevel = rootIssueId === parentIssueId;
  // under an expanded sub-work item its own, in the one group of a list ungrouped
  const grouped: Record<string, string[]> = isRootLevel
    ? getGroupedSubWorkItems(rootIssueId)
    : { "": subIssuesByIssueId(parentIssueId) ?? [] };
  const groups = getGroupByColumns({
    stores,
    t,
    groupBy: isRootLevel ? (getSubIssueFilters(rootIssueId).displayFilters?.group_by ?? null) : null,
    includeNone: true,
    isWorkspaceLevel: false,
    groupIds: Object.keys(grouped),
    workspaceSlug,
    projectId,
  });
  return (groups ?? []).map((group) => ({ group, workItemIds: grouped[group.id] ?? [] }));
}
