/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { isEmpty } from "lodash-es";
// nerve imports
import { ISSUE_DISPLAY_PROPERTIES_KEYS, STATE_GROUPS } from "@nerve/constants";
import type { StateGroup } from "@nerve/api-client";
import type { IIssueDisplayFilterOptions, IIssueDisplayProperties } from "@nerve/types";
import { EIssueLayoutTypes } from "@nerve/types";

/**
 * Whether a work item's due date is to stand out: its day has come, and the work is not over. The caller says which day
 * it is, as what it shows has to go on with the day; both days are written as nerve writes one, "2026-10-15".
 */
export const shouldHighlightIssueDueDate = (
  date: string | null,
  stateGroup: StateGroup | undefined,
  today: string
): boolean => {
  if (!date || !stateGroup) return false;
  // if the issue is completed or cancelled, don't highlight the due date
  if ([STATE_GROUPS.completed.key, STATE_GROUPS.cancelled.key].includes(stateGroup)) return false;

  // days so written sort as they follow each other
  return date <= today;
};

export const getDescriptionPlaceholderI18n = (isFocused: boolean, isDescriptionEmpty: boolean): string =>
  isDescriptionEmpty && !isFocused ? "common.click_to_add_description" : "common.press_for_commands";

/**
 * @description This method is used to apply the display filters on the issues
 * @param {IIssueDisplayFilterOptions} displayFilters
 * @returns {IIssueDisplayFilterOptions}
 */
export const getComputedDisplayFilters = (
  displayFilters: IIssueDisplayFilterOptions = {},
  defaultValues?: IIssueDisplayFilterOptions
): IIssueDisplayFilterOptions => {
  const filters = !isEmpty(displayFilters) ? displayFilters : defaultValues;
  return {
    calendar: {
      show_weekends: filters?.calendar?.show_weekends || false,
      layout: filters?.calendar?.layout || "month",
    },
    layout: filters?.layout || EIssueLayoutTypes.LIST,
    order_by: filters?.order_by || "sort_order",
    group_by: filters?.group_by || null,
    sub_group_by: filters?.sub_group_by || null,
    sub_issue: filters?.sub_issue || false,
    show_empty_groups: filters?.show_empty_groups || false,
  };
};

/** What a list shows of its work items: every property but those turned off. */
export const getComputedDisplayProperties = (shown: IIssueDisplayProperties = {}): Required<IIssueDisplayProperties> =>
  Object.fromEntries(
    ISSUE_DISPLAY_PROPERTIES_KEYS.map((property) => [property, shown[property] ?? true])
  ) as Required<IIssueDisplayProperties>;

export const generateWorkItemLink = ({
  workspaceSlug,
  projectId,
  issueId,
  projectIdentifier,
  sequenceId,
  isArchived = false,
}: {
  workspaceSlug: string | undefined | null;
  projectId: string | undefined | null;
  issueId: string | undefined | null;
  projectIdentifier: string | undefined | null;
  sequenceId: string | number | undefined | null;
  isArchived?: boolean;
}): string => {
  const archiveIssueLink = `/${workspaceSlug}/projects/${projectId}/archives/issues/${issueId}`;
  const workItemLink = `/${workspaceSlug}/browse/${projectIdentifier}-${sequenceId}`;

  return isArchived ? archiveIssueLink : workItemLink;
};
