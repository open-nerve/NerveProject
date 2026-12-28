/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { FC } from "react";
import {
  AttachOutline,
  CalendarOutline,
  CyclesOutline,
  DueDateOutline,
  LabelsOutline,
  LinkOutline,
  MembersOutline,
  ModuleOutline,
  PriorityOutline,
  StartDateOutline,
  StateOutline,
  WorkItemsOutline,
} from "@makeplane/propel/icons";
// nerve types
import type { SpreadsheetProperty } from "@nerve/constants";
import type { ISvgIcons } from "@nerve/propel/icons";
import type { TSpreadsheetColumn } from "@nerve/types";
// components
import {
  SpreadsheetAssigneeColumn,
  SpreadsheetAttachmentColumn,
  SpreadsheetCreatedOnColumn,
  SpreadsheetCycleColumn,
  SpreadsheetDueDateColumn,
  SpreadsheetLabelColumn,
  SpreadsheetLinkColumn,
  SpreadsheetModuleColumn,
  SpreadsheetPriorityColumn,
  SpreadsheetStartDateColumn,
  SpreadsheetStateColumn,
  SpreadsheetSubIssueColumn,
  SpreadsheetUpdatedOnColumn,
} from "@/components/issues/issue-layouts/spreadsheet/columns";

type Column = {
  /** The icon of the column's head. */
  Icon: FC<ISvgIcons>;
  Cell: TSpreadsheetColumn;
  /** The cell waits for its change, and is told where it is refused; the others go on. */
  waits?: true;
};
/** The table's columns, as they are drawn; their order, titles and sorts are SPREADSHEET_PROPERTY_DETAILS. */
export const SPREADSHEET_COLUMNS: Record<SpreadsheetProperty, Column> = {
  state: { Icon: StateOutline, Cell: SpreadsheetStateColumn },
  priority: { Icon: PriorityOutline, Cell: SpreadsheetPriorityColumn },
  assignee: { Icon: MembersOutline, Cell: SpreadsheetAssigneeColumn },
  // the picker keeps what was typed in it if its change is refused
  labels: { Icon: LabelsOutline, Cell: SpreadsheetLabelColumn, waits: true },
  modules: { Icon: ModuleOutline, Cell: SpreadsheetModuleColumn },
  cycle: { Icon: CyclesOutline, Cell: SpreadsheetCycleColumn },
  start_date: { Icon: StartDateOutline, Cell: SpreadsheetStartDateColumn },
  due_date: { Icon: DueDateOutline, Cell: SpreadsheetDueDateColumn },
  created_on: { Icon: CalendarOutline, Cell: SpreadsheetCreatedOnColumn },
  updated_on: { Icon: CalendarOutline, Cell: SpreadsheetUpdatedOnColumn },
  link: { Icon: LinkOutline, Cell: SpreadsheetLinkColumn },
  attachment_count: { Icon: AttachOutline, Cell: SpreadsheetAttachmentColumn },
  sub_issue_count: { Icon: WorkItemsOutline, Cell: SpreadsheetSubIssueColumn },
};
