/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { Issue } from "@nerve/api-client";

// nerve imports
import { SUB_ISSUES_DEFAULT_DISPLAY_PROPERTIES } from "@nerve/constants";
// nerve types
import type {
  IIssueDisplayProperties,
  IIssueFilterOptions,
  IIssueFilters,
  IIssueDisplayFilterOptions,
} from "@nerve/types";

/**
 * The DOM id of a work item's row or card where it is: in one of its groups, there in a lane or under the row that it is
 * open under (that one's id), or on its day of a calendar. A drop highlights what is in its place. A page shows a work
 * item in several, so nothing that shows one has an id made of its own alone; what looks for any of them goes by
 * data-issue-id.
 */
export const getIssueBlockId = (issueId: string | undefined, groupId: string | undefined, within?: string) =>
  `issue_${issueId}_${groupId}_${within}`;

/**
 * This Method returns if the issue is new or not
 * @param issue
 * @returns
 */
export const isIssueNew = (issue: Issue) => {
  const createdDate = new Date(issue.created_at);
  const currentDate = new Date();
  const diff = currentDate.getTime() - createdDate.getTime();
  return diff < 30000;
};

/**
 * This method returns if the filters are applied
 * @param filters
 * @returns
 */
export const isDisplayFiltersApplied = (filters: Partial<IIssueFilters>): boolean => {
  const isDisplayPropertiesApplied = Object.keys(SUB_ISSUES_DEFAULT_DISPLAY_PROPERTIES).some(
    (key) => !filters.displayProperties?.[key as keyof IIssueDisplayProperties]
  );

  const changedDisplayFilters = Object.keys(filters.displayFilters ?? {}).some((key) => {
    const value = filters.displayFilters?.[key as keyof IIssueDisplayFilterOptions];
    if (!value) return false;
    // -create_at is the default order
    if (key === "order_by") {
      return value !== "-created_at";
    }
    return true;
  });

  return isDisplayPropertiesApplied || changedDisplayFilters;
};

/**
 * This method returns if the filters are applied
 * @param filters
 * @returns
 */
export const isFiltersApplied = (filters: IIssueFilterOptions): boolean =>
  Object.values(filters).some((value) => {
    if (Array.isArray(value)) return value.length > 0;
    return value !== undefined && value !== null && value !== "";
  });

/**
 * Calculates the minimum width needed for issue identifiers in list layouts
 * @param projectIdentifierLength - Length of the project identifier (e.g., "PROJ" = 4)
 * @param sequenceId - Actual sequence ID of a displayed work item (e.g., 1234)
 * @returns Width in pixels needed to display the identifier
 *
 * @example
 * // For "PROJ-1234"
 * calculateIdentifierWidth(4, 1234) // Returns width for "PROJ" + "-" + "1234"
 */
export const calculateIdentifierWidth = (projectIdentifierLength: number, sequenceId: number): number => {
  const sequenceDigits = Math.max(1, Math.floor(Math.log10(sequenceId)) + 1);
  return projectIdentifierLength * 7 + 7 + sequenceDigits * 7; // project identifier chars + dash + sequence digits
};
