/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { EIssueLayoutTypes } from "@nerve/types";

type IssueLayout = {
  key: EIssueLayoutTypes;
  i18n_title: string;
  i18n_label: string;
  /** Whether a small screen's header offers it. */
  onSmallScreens: boolean;
};

const ISSUE_LAYOUT_MAP: Record<EIssueLayoutTypes, IssueLayout> = {
  [EIssueLayoutTypes.LIST]: {
    key: EIssueLayoutTypes.LIST,
    i18n_title: "issue.layouts.title.list",
    i18n_label: "issue.layouts.list",
    onSmallScreens: true,
  },
  [EIssueLayoutTypes.KANBAN]: {
    key: EIssueLayoutTypes.KANBAN,
    i18n_title: "issue.layouts.title.kanban",
    i18n_label: "issue.layouts.kanban",
    onSmallScreens: true,
  },
  [EIssueLayoutTypes.CALENDAR]: {
    key: EIssueLayoutTypes.CALENDAR,
    i18n_title: "issue.layouts.title.calendar",
    i18n_label: "issue.layouts.calendar",
    onSmallScreens: true,
  },
  [EIssueLayoutTypes.SPREADSHEET]: {
    key: EIssueLayoutTypes.SPREADSHEET,
    i18n_title: "issue.layouts.title.spreadsheet",
    i18n_label: "issue.layouts.spreadsheet",
    onSmallScreens: false,
  },
};

export const ISSUE_LAYOUTS: IssueLayout[] = Object.values(ISSUE_LAYOUT_MAP);
