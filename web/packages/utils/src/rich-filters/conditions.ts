/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { isEqual, sortBy } from "lodash-es";
import { v4 as uuidv4 } from "uuid";
// nerve imports
import type { TFilterCondition, TFilterConditionPayload, TFilterProperty, TFilterValue } from "@nerve/types";
// local imports
import { hasValidValue } from "./values";

/** A condition of the page, with an id of its own. */
export const createFilterCondition = <P extends TFilterProperty, V extends TFilterValue>(
  condition: TFilterConditionPayload<P, V>
): TFilterCondition<P, V> => ({ id: uuidv4(), ...condition });

/** What of the conditions filters the list: not their ids, nor the order of them or of the options they name. */
const meaningOf = <P extends TFilterProperty>(conditions: readonly TFilterCondition<P>[]) =>
  sortBy(
    conditions
      .filter(({ value }) => hasValidValue(value))
      .map(({ property, operator, value }) => ({ property, operator, value: [value].flat().toSorted() })),
    (condition) => JSON.stringify(condition)
  );

/** Whether both filter a list alike; a condition without a value does not count. */
export const areSameConditions = <P extends TFilterProperty>(
  one: readonly TFilterCondition<P>[],
  other: readonly TFilterCondition<P>[]
): boolean => isEqual(meaningOf(one), meaningOf(other));
