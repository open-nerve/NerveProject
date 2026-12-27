/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

export enum E_SORT_ORDER {
  ASC = "asc",
  DESC = "desc",
}
export const DATE_AFTER_FILTER_OPTIONS = [
  {
    i18n_name: "date_filter.one_week_from_now",
    value: "1_weeks;after;fromnow",
  },
  {
    i18n_name: "date_filter.two_weeks_from_now",
    value: "2_weeks;after;fromnow",
  },
  {
    i18n_name: "date_filter.one_month_from_now",
    value: "1_months;after;fromnow",
  },
  {
    i18n_name: "date_filter.two_months_from_now",
    value: "2_months;after;fromnow",
  },
];

export const DATE_BEFORE_FILTER_OPTIONS = [
  {
    i18n_name: "date_filter.one_week_ago",
    value: "1_weeks;before;fromnow",
  },
  {
    i18n_name: "date_filter.two_weeks_ago",
    value: "2_weeks;before;fromnow",
  },
  {
    i18n_name: "date_filter.one_month_ago",
    value: "1_months;before;fromnow",
  },
];

/**
 * The first and the last day of each preset a list is filtered by, as days before today: the last 7 are today and the 6
 * before it.
 */
export const DATE_PRESET_DAYS = {
  today: [0, 0],
  yesterday: [1, 1],
  last_7_days: [6, 0],
  last_30_days: [29, 0],
} as const;

export type TDatePreset = keyof typeof DATE_PRESET_DAYS;

export const PROJECT_CREATED_AT_FILTER_OPTIONS = [
  {
    i18n_name: "common.today",
    value: "today;custom;custom",
  },
  {
    i18n_name: "workspace_projects.created_at_filter.yesterday",
    value: "yesterday;custom;custom",
  },
  {
    i18n_name: "workspace_projects.created_at_filter.last_7_days",
    value: "last_7_days;custom;custom",
  },
  {
    i18n_name: "workspace_projects.created_at_filter.last_30_days",
    value: "last_30_days;custom;custom",
  },
];
