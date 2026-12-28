/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */

// A page's work items in groups, in the layout given, for the tests of what a group shows and takes: the layouts, their
// cards and the page's drag hook as its roots have them, over the stores of a tab (fake-issues.ts).

import { observer } from "mobx-react";
import { MemoryRouter } from "react-router";
import { SWRConfig } from "swr";
import { EIssuesStoreType } from "@nerve/types";
import type { TIssueGroupByOptions } from "@nerve/types";
import { useGroupIssuesDragNDrop } from "@/components/issues/issue-layouts/use-group-dragndrop";
import { StoreContext } from "@/hooks/store/store-context";
import type { RootStore } from "@/store/root.store";
import { KanBan } from "./kanban/default";
import { KanBanSwimLanes } from "./kanban/swimlanes";
import { List } from "./list/default";
import { FakeRows } from "./fake-row-capabilities";

export type Shown = {
  layout: "list" | "board" | "lanes";
  grouping: TIssueGroupByOptions;
  lanes?: TIssueGroupByOptions;
  /** The page is a cycle's, not the project's. */
  ofCycle?: boolean;
  /** The page's option to show its empty groups is off. */
  hidesEmpty?: boolean;
  /** The groups offer a new work item. */
  takesNew?: boolean;
};

const Groups = observer(function Groups({ app, ...shown }: Shown & { app: RootStore }) {
  const { layout, grouping, lanes, ofCycle = false, hidesEmpty = false, takesNew = false } = shown;
  const issues = ofCycle ? app.issue.cycleIssues : app.issue.projectIssues;
  const type = ofCycle ? EIssuesStoreType.CYCLE : EIssuesStoreType.PROJECT;
  const onDrop = useGroupIssuesDragNDrop(type, "sort_order", grouping, lanes);
  const common = {
    groups: issues.groups!,
    orderBy: "sort_order" as const,
    collapsedGroups: { group_by: [], sub_group_by: [] },
    handleOnDrop: onDrop,
    showEmptyGroup: !hidesEmpty,
    loadMoreIssues: () => {},
    handleCollapsedGroups: () => {},
    disableIssueCreation: !takesNew,
  };
  if (layout === "list") return <List {...common} enableIssueQuickAdd={takesNew} group_by={grouping} />;
  const Board = layout === "lanes" ? KanBanSwimLanes : KanBan;
  const count = issues.getGroupIssueCount;
  const board = { enableQuickIssueCreate: takesNew, getGroupIssueCount: count, sub_group_by: lanes ?? null };
  return <Board {...common} {...board} group_by={grouping} />;
});

export const GroupedPage = ({ app, ...shown }: Shown & { app: RootStore }) => (
  <SWRConfig value={{ provider: () => new Map() }}>
    <StoreContext.Provider value={app}>
      <FakeRows>
        <MemoryRouter>
          <Groups app={app} {...shown} />
        </MemoryRouter>
      </FakeRows>
    </StoreContext.Provider>
  </SWRConfig>
);
