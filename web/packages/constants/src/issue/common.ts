/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { Issue, IssueListOrder } from "@nerve/api-client";

import type {
  TIssueGroupByOptions,
  TIssueOrderByOptions,
  IIssueDisplayProperties,
  IIssueFilterOptions,
  EIssuesStoreType,
} from "@nerve/types";

export type TIssuePriorities = "urgent" | "high" | "medium" | "low" | "none";

/** The priorities, highest first, each named by the text of its own key. */
export const ISSUE_PRIORITIES: { key: TIssuePriorities }[] = [
  { key: "urgent" },
  { key: "high" },
  { key: "medium" },
  { key: "low" },
  { key: "none" },
];

/** The groupings a work item is dragged between, its drop sending the target group's value (P7b spec 2.7). */
export const DRAG_ALLOWED_GROUPS: TIssueGroupByOptions[] = [
  "state",
  "priority",
  "assignees",
  "labels",
  "cycle",
  "module",
];

export type TCreateModalStoreTypes =
  | EIssuesStoreType.PROJECT
  | EIssuesStoreType.PROFILE
  | EIssuesStoreType.CYCLE
  | EIssuesStoreType.MODULE
  | EIssuesStoreType.PROJECT_VIEW
  | EIssuesStoreType.GLOBAL;

export const ISSUE_GROUP_BY_OPTIONS: {
  key: TIssueGroupByOptions;
  titleTranslationKey: string;
}[] = [
  { key: "state", titleTranslationKey: "common.states" },
  { key: "state_detail.group", titleTranslationKey: "common.state_groups" },
  { key: "priority", titleTranslationKey: "common.priority" },
  { key: "project", titleTranslationKey: "common.project" }, // required this on my issues
  { key: "cycle", titleTranslationKey: "common.cycle" },
  { key: "module", titleTranslationKey: "common.modules" },
  { key: "labels", titleTranslationKey: "common.labels" },
  { key: "assignees", titleTranslationKey: "common.assignees" },
  { key: "created_by", titleTranslationKey: "common.created_by" },
  { key: null, titleTranslationKey: "common.none" },
];

export const ISSUE_ORDER_BY_OPTIONS: {
  key: TIssueOrderByOptions;
  titleTranslationKey: string;
}[] = [
  { key: "sort_order", titleTranslationKey: "common.order_by.manual" },
  { key: "-created_at", titleTranslationKey: "common.order_by.last_created" },
  { key: "-updated_at", titleTranslationKey: "common.order_by.last_updated" },
  { key: "start_date", titleTranslationKey: "common.order_by.start_date" },
  { key: "target_date", titleTranslationKey: "common.order_by.due_date" },
  { key: "-priority", titleTranslationKey: "common.priority" },
];

type DisplayProperty = keyof IIssueDisplayProperties;
/** Every property a list shows of its work items, by its name, in the order the display's panel has them. */
export const DISPLAY_PROPERTY_TITLES: Record<DisplayProperty, string> = {
  key: "issue.display.properties.id",
  assignee: "common.assignee",
  start_date: "common.order_by.start_date",
  due_date: "common.order_by.due_date",
  labels: "common.labels",
  priority: "common.priority",
  state: "common.state",
  sub_issue_count: "issue.display.properties.sub_issue_count",
  link: "common.link",
  attachment_count: "content_files.title",
  created_on: "common.sort.created_on",
  updated_on: "common.sort.updated_on",
  modules: "common.modules",
  cycle: "common.cycle",
};
export const ISSUE_DISPLAY_PROPERTIES_KEYS = Object.keys(DISPLAY_PROPERTY_TITLES) as DisplayProperty[];

export const SUB_ISSUES_DISPLAY_PROPERTIES_KEYS: (keyof IIssueDisplayProperties)[] = [
  "key",
  "assignee",
  "start_date",
  "due_date",
  "priority",
  "state",
];

/** What a work item's sub-work items show until the user chooses otherwise. */
export const SUB_ISSUES_DEFAULT_DISPLAY_PROPERTIES = {
  key: true,
  assignee: true,
  start_date: true,
  due_date: true,
  labels: true,
  priority: true,
  state: true,
};

/** A property with a column in the table; the work item's id is in its name's. */
export type SpreadsheetProperty = Exclude<DisplayProperty, "key">;
/** The table's columns, in their order: the head of each, and nerve's orders that its menu sorts by. */
export const SPREADSHEET_PROPERTY_DETAILS: Record<
  SpreadsheetProperty,
  {
    i18n_title: string;
    ascendingOrderKey: IssueListOrder;
    i18n_ascending_title: string;
    descendingOrderKey: IssueListOrder;
    i18n_descending_title: string;
  }
> = {
  state: {
    i18n_title: "common.state",
    ascendingOrderKey: "state_name",
    i18n_ascending_title: "common.sort.ends.a",
    descendingOrderKey: "-state_name",
    i18n_descending_title: "common.sort.ends.z",
  },
  priority: {
    i18n_title: "common.priority",
    ascendingOrderKey: "priority",
    i18n_ascending_title: "none",
    descendingOrderKey: "-priority",
    i18n_descending_title: "urgent",
  },
  assignee: {
    i18n_title: "common.assignees",
    ascendingOrderKey: "assignee_name",
    i18n_ascending_title: "common.sort.ends.a",
    descendingOrderKey: "-assignee_name",
    i18n_descending_title: "common.sort.ends.z",
  },
  labels: {
    i18n_title: "common.labels",
    ascendingOrderKey: "label_name",
    i18n_ascending_title: "common.sort.ends.a",
    descendingOrderKey: "-label_name",
    i18n_descending_title: "common.sort.ends.z",
  },
  modules: {
    i18n_title: "common.modules",
    ascendingOrderKey: "module_name",
    i18n_ascending_title: "common.sort.ends.a",
    descendingOrderKey: "-module_name",
    i18n_descending_title: "common.sort.ends.z",
  },
  cycle: {
    i18n_title: "common.cycle",
    ascendingOrderKey: "cycle_name",
    i18n_ascending_title: "common.sort.ends.a",
    descendingOrderKey: "-cycle_name",
    i18n_descending_title: "common.sort.ends.z",
  },
  start_date: {
    i18n_title: "common.order_by.start_date",
    ascendingOrderKey: "-start_date",
    i18n_ascending_title: "common.sort.ends.new",
    descendingOrderKey: "start_date",
    i18n_descending_title: "common.sort.ends.old",
  },
  due_date: {
    i18n_title: "common.order_by.due_date",
    ascendingOrderKey: "-target_date",
    i18n_ascending_title: "common.sort.ends.new",
    descendingOrderKey: "target_date",
    i18n_descending_title: "common.sort.ends.old",
  },
  created_on: {
    i18n_title: "common.sort.created_on",
    ascendingOrderKey: "-created_at",
    i18n_ascending_title: "common.sort.ends.new",
    descendingOrderKey: "created_at",
    i18n_descending_title: "common.sort.ends.old",
  },
  updated_on: {
    i18n_title: "common.sort.updated_on",
    ascendingOrderKey: "-updated_at",
    i18n_ascending_title: "common.sort.ends.new",
    descendingOrderKey: "updated_at",
    i18n_descending_title: "common.sort.ends.old",
  },
  link: {
    i18n_title: "common.link",
    ascendingOrderKey: "-link_count",
    i18n_ascending_title: "common.sort.ends.most",
    descendingOrderKey: "link_count",
    i18n_descending_title: "common.sort.ends.least",
  },
  attachment_count: {
    i18n_title: "content_files.title",
    ascendingOrderKey: "-attachment_count",
    i18n_ascending_title: "common.sort.ends.most",
    descendingOrderKey: "attachment_count",
    i18n_descending_title: "common.sort.ends.least",
  },
  sub_issue_count: {
    i18n_title: "issue.display.properties.sub_issue",
    ascendingOrderKey: "-sub_issues_count",
    i18n_ascending_title: "common.sort.ends.most",
    descendingOrderKey: "sub_issues_count",
    i18n_descending_title: "common.sort.ends.least",
  },
};
export const SPREADSHEET_PROPERTY_LIST = Object.keys(SPREADSHEET_PROPERTY_DETAILS) as SpreadsheetProperty[];

// Map filter keys to their corresponding issue property keys
export const FILTER_TO_ISSUE_MAP: Partial<Record<keyof IIssueFilterOptions, keyof Issue>> = {
  assignees: "assignee_ids",
  created_by: "created_by_id",
  labels: "label_ids",
  priority: "priority",
  project: "project_id",
  state: "state_id",
} as const;
