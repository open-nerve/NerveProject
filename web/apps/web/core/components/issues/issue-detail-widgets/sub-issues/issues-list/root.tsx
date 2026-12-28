/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useCallback, useContext } from "react";
import type { Issue } from "@nerve/api-client";
import { observer } from "mobx-react";
// nerve imports
import { FilterOutline } from "@makeplane/propel/icons";
import { useTranslation } from "@nerve/i18n";
import { Button } from "@nerve/propel/button";
import type { TSubIssueOperations } from "@nerve/types";
// components
import { getGroupByColumns } from "@/components/issues/issue-layouts/group-columns";
// hooks
import { StoreContext } from "@/hooks/store/store-context";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
// local imports
import { SubIssuesListGroup } from "./list-group";

type Props = {
  workspaceSlug: string;
  projectId: string;
  parentIssueId: string;
  rootIssueId: string;
  spacingLeft: number;
  canEdit: boolean;
  openRowDialog: (kind: "update" | "delete", parentIssueId: string, issue: Issue) => void;
  subIssueOperations: TSubIssueOperations;
};

// The function has a name of its own: by the const's, the lists inside would be it and not its observer, and not drawn
// again as they are read again.
export const SubIssuesListRoot = observer(function SubIssuesListOf(props: Props) {
  const {
    workspaceSlug,
    projectId,
    parentIssueId,
    rootIssueId,
    canEdit,
    openRowDialog,
    subIssueOperations,
    spacingLeft = 0,
  } = props;
  const { t } = useTranslation();
  // store hooks
  const stores = useContext(StoreContext);
  const {
    subIssues: {
      subIssuesByIssueId,
      filters: { getSubIssueFilters, getGroupedSubWorkItems, getFilteredSubWorkItems, resetFilters },
    },
  } = useIssueDetail();

  // what a work item of the list shows under it once it is expanded: a list of its own sub-work items, further in
  const renderSubIssues = useCallback(
    (issue: Issue) => (
      <SubIssuesListRoot
        workspaceSlug={workspaceSlug}
        projectId={issue.project_id}
        parentIssueId={issue.id}
        rootIssueId={rootIssueId}
        spacingLeft={spacingLeft + 22}
        canEdit={canEdit}
        openRowDialog={openRowDialog}
        subIssueOperations={subIssueOperations}
      />
    ),
    [workspaceSlug, rootIssueId, spacingLeft, canEdit, openRowDialog, subIssueOperations]
  );

  // derived values
  const filters = getSubIssueFilters(rootIssueId);
  const isRootLevel = rootIssueId === parentIssueId;
  const group_by = isRootLevel ? (filters?.displayFilters?.group_by ?? null) : null;
  const filteredSubWorkItemsCount = (getFilteredSubWorkItems(rootIssueId, filters.filters ?? {}) ?? []).length;

  // the work items shown, by group; under an expanded sub-work item its own, in the one group of a list ungrouped
  const grouped: Record<string, string[]> = isRootLevel
    ? getGroupedSubWorkItems(rootIssueId)
    : { "": subIssuesByIssueId(parentIssueId) ?? [] };

  const groups = getGroupByColumns({
    stores,
    t,
    groupBy: group_by,
    includeNone: true,
    isWorkspaceLevel: false,
    groupIds: Object.keys(grouped),
    workspaceSlug,
    projectId,
  });

  return (
    <div className="relative">
      {isRootLevel && filteredSubWorkItemsCount === 0 ? (
        <div className="flex flex-col items-center justify-center gap-4 p-10">
          <div className="flex flex-col items-center gap-2">
            <div className="flex size-8 items-center justify-center rounded-sm bg-layer-1">
              <FilterOutline />
            </div>
            <span className="text-13 font-medium">{t("sub_work_item.empty_state.sub_list_filters.title")}</span>
            <span className="text-11 text-tertiary">{t("sub_work_item.empty_state.sub_list_filters.description")}</span>
          </div>
          <Button variant="secondary" onClick={() => resetFilters(rootIssueId)}>
            {t("common.clear_filters")}
          </Button>
        </div>
      ) : (
        groups?.map((group) => (
          <SubIssuesListGroup
            key={group.id}
            workItemIds={grouped[group.id] ?? []}
            projectId={projectId}
            workspaceSlug={workspaceSlug}
            group={group}
            canEdit={canEdit}
            parentIssueId={parentIssueId}
            rootIssueId={rootIssueId}
            openRowDialog={openRowDialog}
            subIssueOperations={subIssueOperations}
            spacingLeft={spacingLeft}
            renderSubIssues={renderSubIssues}
          />
        ))
      )}
    </div>
  );
});
