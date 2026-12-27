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

export const ISSUE_DISPLAY_PROPERTIES_KEYS: (keyof IIssueDisplayProperties)[] = [
  "assignee",
  "start_date",
  "due_date",
  "labels",
  "key",
  "priority",
  "state",
  "sub_issue_count",
  "link",
  "attachment_count",
  "created_on",
  "updated_on",
  "modules",
  "cycle",
];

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

export const ISSUE_DISPLAY_PROPERTIES: {
  key: keyof IIssueDisplayProperties;
  titleTranslationKey: string;
}[] = [
  {
    key: "key",
    titleTranslationKey: "issue.display.properties.id",
  },
  {
    key: "assignee",
    titleTranslationKey: "common.assignee",
  },
  {
    key: "start_date",
    titleTranslationKey: "common.order_by.start_date",
  },
  {
    key: "due_date",
    titleTranslationKey: "common.order_by.due_date",
  },
  { key: "labels", titleTranslationKey: "common.labels" },
  {
    key: "priority",
    titleTranslationKey: "common.priority",
  },
  { key: "state", titleTranslationKey: "common.state" },
  {
    key: "sub_issue_count",
    titleTranslationKey: "issue.display.properties.sub_issue_count",
  },
  { key: "link", titleTranslationKey: "common.link" },
  { key: "attachment_count", titleTranslationKey: "content_files.title" },
  { key: "created_on", titleTranslationKey: "common.sort.created_on" },
  { key: "updated_on", titleTranslationKey: "common.sort.updated_on" },
  { key: "modules", titleTranslationKey: "common.modules" },
  { key: "cycle", titleTranslationKey: "common.cycle" },
];

export const SPREADSHEET_PROPERTY_LIST: (keyof IIssueDisplayProperties)[] = [
  "state",
  "priority",
  "assignee",
  "labels",
  "modules",
  "cycle",
  "start_date",
  "due_date",
  "created_on",
  "updated_on",
  "link",
  "attachment_count",
  "sub_issue_count",
];

export const SPREADSHEET_PROPERTY_DETAILS: {
  [key in keyof IIssueDisplayProperties]: {
    i18n_title: string;
    ascendingOrderKey: IssueListOrder;
    i18n_ascending_title: string;
    descendingOrderKey: IssueListOrder;
    i18n_descending_title: string;
    icon: string;
  };
} = {
  assignee: {
    i18n_title: "common.assignees",
    ascendingOrderKey: "assignee_name",
    i18n_ascending_title: "common.sort.ends.a",
    descendingOrderKey: "-assignee_name",
    i18n_descending_title: "common.sort.ends.z",
    icon: "MembersOutline",
  },
  created_on: {
    i18n_title: "common.sort.created_on",
    ascendingOrderKey: "-created_at",
    i18n_ascending_title: "common.sort.ends.new",
    descendingOrderKey: "created_at",
    i18n_descending_title: "common.sort.ends.old",
    icon: "CalendarOutline",
  },
  due_date: {
    i18n_title: "common.order_by.due_date",
    ascendingOrderKey: "-target_date",
    i18n_ascending_title: "common.sort.ends.new",
    descendingOrderKey: "target_date",
    i18n_descending_title: "common.sort.ends.old",
    icon: "DueDateOutline",
  },
  labels: {
    i18n_title: "common.labels",
    ascendingOrderKey: "label_name",
    i18n_ascending_title: "common.sort.ends.a",
    descendingOrderKey: "-label_name",
    i18n_descending_title: "common.sort.ends.z",
    icon: "LabelsOutline",
  },
  priority: {
    i18n_title: "common.priority",
    ascendingOrderKey: "priority",
    i18n_ascending_title: "none",
    descendingOrderKey: "-priority",
    i18n_descending_title: "urgent",
    icon: "PriorityOutline",
  },
  start_date: {
    i18n_title: "common.order_by.start_date",
    ascendingOrderKey: "-start_date",
    i18n_ascending_title: "common.sort.ends.new",
    descendingOrderKey: "start_date",
    i18n_descending_title: "common.sort.ends.old",
    icon: "StartDateOutline",
  },
  state: {
    i18n_title: "common.state",
    ascendingOrderKey: "state_name",
    i18n_ascending_title: "common.sort.ends.a",
    descendingOrderKey: "-state_name",
    i18n_descending_title: "common.sort.ends.z",
    icon: "StateOutline",
  },
  updated_on: {
    i18n_title: "common.sort.updated_on",
    ascendingOrderKey: "-updated_at",
    i18n_ascending_title: "common.sort.ends.new",
    descendingOrderKey: "updated_at",
    i18n_descending_title: "common.sort.ends.old",
    icon: "CalendarOutline",
  },
  link: {
    i18n_title: "common.link",
    ascendingOrderKey: "-link_count",
    i18n_ascending_title: "common.sort.ends.most",
    descendingOrderKey: "link_count",
    i18n_descending_title: "common.sort.ends.least",
    icon: "Link2",
  },
  attachment_count: {
    i18n_title: "content_files.title",
    ascendingOrderKey: "-attachment_count",
    i18n_ascending_title: "common.sort.ends.most",
    descendingOrderKey: "attachment_count",
    i18n_descending_title: "common.sort.ends.least",
    icon: "AttachOutline",
  },
  sub_issue_count: {
    i18n_title: "issue.display.properties.sub_issue",
    ascendingOrderKey: "-sub_issues_count",
    i18n_ascending_title: "common.sort.ends.most",
    descendingOrderKey: "sub_issues_count",
    i18n_descending_title: "common.sort.ends.least",
    icon: "WorkItemsOutline",
  },
  modules: {
    i18n_title: "common.modules",
    ascendingOrderKey: "module_name",
    i18n_ascending_title: "common.sort.ends.a",
    descendingOrderKey: "-module_name",
    i18n_descending_title: "common.sort.ends.z",
    icon: "ModuleOutline",
  },
  cycle: {
    i18n_title: "common.cycle",
    ascendingOrderKey: "cycle_name",
    i18n_ascending_title: "common.sort.ends.a",
    descendingOrderKey: "-cycle_name",
    i18n_descending_title: "common.sort.ends.z",
    icon: "CyclesOutline",
  },
};

// Map filter keys to their corresponding issue property keys
export const FILTER_TO_ISSUE_MAP: Partial<Record<keyof IIssueFilterOptions, keyof Issue>> = {
  assignees: "assignee_ids",
  created_by: "created_by_id",
  labels: "label_ids",
  priority: "priority",
  project: "project_id",
  state: "state_id",
} as const;
