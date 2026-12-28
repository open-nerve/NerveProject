/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// local imports
import type { TFilterCondition, TFilterProperty } from "./condition";

/**
 * External filter format
 */
export type TExternalFilter = Record<string, unknown> | undefined | null;

/**
 * Adapter for converting between the conditions of the page and the format its filters are saved in.
 * @template P - Filter property type (e.g., 'state_id', 'priority', 'assignee')
 * @template E - External filter format type (e.g., work item filters, automation filters)
 */
export interface IFilterAdapter<P extends TFilterProperty, E extends TExternalFilter> {
  /**
   * The conditions of an external filter, none where it has none.
   */
  toInternal(externalFilter: E): TFilterCondition<P>[];
  /**
   * The external filter of the conditions that have a value.
   */
  toExternal(conditions: readonly TFilterCondition<P>[]): E;
}
