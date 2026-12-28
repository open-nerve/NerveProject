/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// local imports
import type { SingleOrArray } from "../utils";
import type { TSupportedOperators } from "./operators";

/**
 * Field property key that can be filtered (e.g., "state", "assignee", "created_at").
 */
export type TFilterProperty = string;

/**
 * Allowed filter values - primitives plus null/undefined for empty states.
 */
export type TFilterValue = string | number | Date | boolean | null | undefined;

/**
 * One condition of a list's filters (e.g., "state is backlog"). The list shows what meets them all.
 * - id: The condition's own while it is on the page: neither saved nor compared
 * - property: Field being filtered
 * - operator: Comparison operator (exact, in, range)
 * - value: Filter value(s) - array for operators that support multiple values, undefined until one is given
 * @template P - Property key type
 * @template V - Value type
 */
export type TFilterCondition<P extends TFilterProperty, V extends TFilterValue = TFilterValue> = {
  id: string;
  property: P;
  operator: TSupportedOperators;
  value: SingleOrArray<V>;
};

/**
 * What a condition is made of.
 * @template P - Property key type
 * @template V - Value type
 */
export type TFilterConditionPayload<P extends TFilterProperty, V extends TFilterValue = TFilterValue> = Omit<
  TFilterCondition<P, V>,
  "id"
>;
