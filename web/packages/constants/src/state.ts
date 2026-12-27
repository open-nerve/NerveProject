/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { StateGroup } from "@nerve/api-client";

export type TDraggableData = {
  groupKey: StateGroup;
  id: string;
};

export const STATE_GROUPS: {
  [key in StateGroup]: {
    key: StateGroup;
    /** The key of the group's name in the page's language. */
    i18n_label: string;
    color: string;
  };
} = {
  backlog: {
    key: "backlog",
    i18n_label: "project_settings.states.groups.backlog",
    color: "#d9d9d9",
  },
  unstarted: {
    key: "unstarted",
    i18n_label: "project_settings.states.groups.unstarted",
    color: "#3f76ff",
  },
  started: {
    key: "started",
    i18n_label: "project_settings.states.groups.started",
    color: "#f59e0b",
  },
  completed: {
    key: "completed",
    i18n_label: "project_settings.states.groups.completed",
    color: "#16a34a",
  },
  cancelled: {
    key: "cancelled",
    i18n_label: "project_settings.states.groups.cancelled",
    color: "#dc2626",
  },
};

export const ARCHIVABLE_STATE_GROUPS = [STATE_GROUPS.completed.key, STATE_GROUPS.cancelled.key];
