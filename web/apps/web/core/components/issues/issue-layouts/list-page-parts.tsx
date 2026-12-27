/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { ComponentType } from "react";
import { EIssuesStoreType, type TListPageType } from "@nerve/types";
import type { PlanningPageStoreType } from "@/hooks/planning-page-domains";
import { ProjectArchivedEmptyState } from "./empty-states/archived-issues";
import { GlobalViewEmptyState } from "./empty-states/global-view";
import { PlanningPageEmptyState } from "./empty-states/planning-page";
import { ProfileViewEmptyState } from "./empty-states/profile-view";
import { ProjectEmptyState, ProjectViewEmptyState } from "./empty-states/project-issues";
import type { IQuickActionProps } from "./list/list-view-types";
import { PLANNING_PAGE_LAYOUTS } from "./planning-page-layouts";
import {
  ArchivedIssueQuickActions,
  PlanningPageIssueQuickActions,
  ProjectIssueQuickActions,
} from "./quick-action-dropdowns";

/** What a list page's layouts draw of the page's own. */
type ListPageParts = {
  /** The menu of a row, or of a card. */
  QuickActions: ComponentType<IQuickActionProps>;
  /** What stands for the list while there is nothing in it. */
  EmptyState: ComponentType;
  /**
   * Whether the whole list is read-only, whatever the caller may do in the project: no creation, inline edit or drag,
   * and the rows' quick actions are read-only.
   */
  useReadOnly: () => boolean;
};

const ofItsProject = { QuickActions: ProjectIssueQuickActions, useReadOnly: () => false };
/** A cycle's or a module's page's, which its domain says (PLANNING_PAGE_LAYOUTS). */
const ofItsDomain = (type: PlanningPageStoreType): ListPageParts => ({
  QuickActions: PlanningPageIssueQuickActions,
  EmptyState: () => <PlanningPageEmptyState storeType={type} />,
  useReadOnly: () => PLANNING_PAGE_LAYOUTS[type].useListState().readOnly,
});

/** Every kind of page that lists work items, by what is its own of what the layouts draw (LIST_PAGES has its facts). */
export const LIST_PAGE_PARTS: Record<TListPageType, ListPageParts> = {
  [EIssuesStoreType.PROJECT]: { ...ofItsProject, EmptyState: ProjectEmptyState },
  [EIssuesStoreType.PROJECT_VIEW]: { ...ofItsProject, EmptyState: ProjectViewEmptyState },
  [EIssuesStoreType.PROFILE]: { ...ofItsProject, EmptyState: ProfileViewEmptyState },
  [EIssuesStoreType.GLOBAL]: { ...ofItsProject, EmptyState: GlobalViewEmptyState },
  [EIssuesStoreType.CYCLE]: ofItsDomain(EIssuesStoreType.CYCLE),
  [EIssuesStoreType.MODULE]: ofItsDomain(EIssuesStoreType.MODULE),
  [EIssuesStoreType.ARCHIVED]: {
    QuickActions: ArchivedIssueQuickActions,
    EmptyState: ProjectArchivedEmptyState,
    useReadOnly: () => false,
  },
};
