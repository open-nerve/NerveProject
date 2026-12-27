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
