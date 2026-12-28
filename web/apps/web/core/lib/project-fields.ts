/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */

/** The fields of a work item that there is nothing to choose for until it has a project. */
export const IN_A_PROJECT = ["state_id", "parent_id", "cycle_id", "module_ids"] as const;
/** The fields that name something of the work item's project, which nerve refuses in any other. */
export const PROJECT_FIELDS = [...IN_A_PROJECT, "assignee_ids", "label_ids"] as const;
