/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useContext } from "react";

import { EIssuesStoreType } from "@nerve/types";
import { StoreContext } from "@/hooks/store/store-context";
import type { IArchivedIssues, IArchivedIssuesFilter } from "@/store/issue/archived";
import type { ICycleIssues } from "@/store/issue/cycle/issue.store";
import type { IPagePreferencesFilter } from "@/store/issue/helpers/page-preferences-filter.store";
import type { IModuleIssues } from "@/store/issue/module/issue.store";
import type { IProfileIssues, IProfileIssuesFilter } from "@/store/issue/profile";
import type { IProjectIssues, IProjectIssuesFilter } from "@/store/issue/project";
import type { ProjectViewIssues } from "@/store/issue/project-view/issue.store";
import type { ProjectViewIssuesFilter } from "@/store/issue/project-view/filter.store";
import type { IIssueRootStore } from "@/store/issue/root.store";
import type { GlobalIssues } from "@/store/issue/workspace/issue.store";
import type { GlobalIssuesFilter } from "@/store/issue/workspace/filter.store";
import type { IWorkspaceDraftIssues } from "@/store/issue/workspace-draft";

export type TStoreIssues = {
  [EIssuesStoreType.WORKSPACE_DRAFT]: {
    issues: IWorkspaceDraftIssues;
  };
  [EIssuesStoreType.PROFILE]: {
    issues: IProfileIssues;
    issuesFilter: IProfileIssuesFilter;
  };
  [EIssuesStoreType.PROJECT]: {
    issues: IProjectIssues;
    issuesFilter: IProjectIssuesFilter;
  };
  [EIssuesStoreType.ARCHIVED]: {
    issues: IArchivedIssues;
    issuesFilter: IArchivedIssuesFilter;
  };
  /** The cycle page's list and preferences, by the cycle each call names; neither follows the route. */
  [EIssuesStoreType.CYCLE]: {
    issues: ICycleIssues;
    issuesFilter: IPagePreferencesFilter;
  };
  /** The module page's list and preferences, by the module each call names; neither follows the route. */
  [EIssuesStoreType.MODULE]: {
    issues: IModuleIssues;
    issuesFilter: IPagePreferencesFilter;
  };
  /** A project's view's page's list and draft of the view, by the view each call names; neither follows the route. */
  [EIssuesStoreType.PROJECT_VIEW]: {
    issues: ProjectViewIssues;
    issuesFilter: ProjectViewIssuesFilter;
  };
  /** A workspace's view's page's list and preferences, by the page each call names; neither follows the route. */
  [EIssuesStoreType.GLOBAL]: {
    issues: GlobalIssues;
    issuesFilter: GlobalIssuesFilter;
  };
  [EIssuesStoreType.DEFAULT]: {
    issues: IProjectIssues;
    issuesFilter: IProjectIssuesFilter;
  };
};

/** Where a list of each kind keeps its work items and its preferences. */
const stores: { [T in EIssuesStoreType]: (issue: IIssueRootStore) => TStoreIssues[T] } = {
  [EIssuesStoreType.WORKSPACE_DRAFT]: (issue) => ({ issues: issue.workspaceDraftIssues }),
  [EIssuesStoreType.PROFILE]: (issue) => ({ issues: issue.profileIssues, issuesFilter: issue.profileIssuesFilter }),
  [EIssuesStoreType.PROJECT]: (issue) => ({ issues: issue.projectIssues, issuesFilter: issue.projectIssuesFilter }),
  [EIssuesStoreType.ARCHIVED]: (issue) => ({ issues: issue.archivedIssues, issuesFilter: issue.archivedIssuesFilter }),
  [EIssuesStoreType.CYCLE]: (issue) => ({ issues: issue.cycleIssues, issuesFilter: issue.cycleIssuesFilter }),
  [EIssuesStoreType.MODULE]: (issue) => ({ issues: issue.moduleIssues, issuesFilter: issue.moduleIssuesFilter }),
  [EIssuesStoreType.PROJECT_VIEW]: (issue) => ({
    issues: issue.projectViewIssues,
    issuesFilter: issue.projectViewIssuesFilter,
  }),
  [EIssuesStoreType.GLOBAL]: (issue) => ({ issues: issue.globalIssues, issuesFilter: issue.globalIssuesFilter }),
  [EIssuesStoreType.DEFAULT]: (issue) => ({ issues: issue.projectIssues, issuesFilter: issue.projectIssuesFilter }),
};

/**
 * The stores of a list of that kind. They say which work items it has, not what these are: whoever shows a work item
 * reads that one by its id (useIssueDetail), and is drawn again as it changes, not as any other does.
 */
export const useIssues = <T extends EIssuesStoreType>(storeType: T): TStoreIssues[T] => {
  const context = useContext(StoreContext);
  if (context === undefined) throw new Error("useIssues must be used within StoreProvider");
  return stores[storeType](context.issue);
};
