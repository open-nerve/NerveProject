/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { isEmpty } from "lodash-es";
// nerve imports
import type {
  IFilterAdapter,
  SingleOrArray,
  TFilterCondition,
  TFilterConditionPayload,
  TFilterValue,
  TSupportedOperators,
  TWorkItemFilterConditionData,
  TWorkItemFilterExpression,
  TWorkItemFilterProperty,
} from "@nerve/types";
import { COMPARISON_OPERATOR, MULTI_VALUE_OPERATORS, WORK_ITEM_FILTER_PROPERTY_KEYS } from "@nerve/types";
import { createFilterCondition, hasValidValue } from "@nerve/utils";

/** What a condition of the work items' filters is made of. */
export type TWorkItemFilterCondition = TFilterConditionPayload<TWorkItemFilterProperty>;

const isWorkItemFilterProperty = (property: string): property is TWorkItemFilterProperty =>
  (WORK_ITEM_FILTER_PROPERTY_KEYS as readonly string[]).includes(property);

/** A value as the page holds it: a list for an operator that takes several. */
const toInternalValue = (operator: TSupportedOperators, value: TFilterValue): SingleOrArray<TFilterValue> => {
  if (typeof value !== "string") return value;
  if (operator === COMPARISON_OPERATOR.RANGE) return value.split(",");
  if (!MULTI_VALUE_OPERATORS.includes(operator) || !value.includes(",")) return value;
  const values = value
    .split(",")
    .map((one) => one.trim())
    .filter((one) => one.length > 0);
  return values.length === 1 ? values[0] : values;
};

/** The condition of an entry, whose key is its property and its operator (state_id__in); undefined where it is none. */
const toInternalCondition = (
  data: TWorkItemFilterConditionData
): TFilterCondition<TWorkItemFilterProperty> | undefined => {
  const entries = Object.entries(data);
  const [, property, operator] = entries[0]?.[0].match(/^(.+)__(.+)$/) ?? [];
  if (entries.length !== 1 || !property || !operator || !isWorkItemFilterProperty(property)) return undefined;
  return createFilterCondition({
    property,
    operator: operator as TSupportedOperators,
    value: toInternalValue(operator as TSupportedOperators, entries[0][1]),
  });
};

/** The work items' filters as the preferences and the views keep them: one condition, or several under `and`. */
export const workItemFiltersAdapter: IFilterAdapter<TWorkItemFilterProperty, TWorkItemFilterExpression> = {
  toInternal(expression) {
    if (isEmpty(expression)) return [];
    const conditions = ("and" in expression ? expression.and : [expression]).map(toInternalCondition);
    const known = conditions.filter((condition) => condition !== undefined);
    if (known.length === conditions.length) return known;
    // The page writes these itself: one it cannot read would be a list filtered by less than is saved, so by nothing.
    console.error("The saved filters hold a condition the page does not know", expression);
    return [];
  },

  toExternal(conditions) {
    const [first, ...others] = conditions
      .filter(({ value }) => hasValidValue(value))
      .map(
        ({ property, operator, value }) =>
          ({
            [`${property}__${operator}`]: Array.isArray(value) ? value.join(",") : value,
          }) as TWorkItemFilterConditionData
      );
    if (!first) return {};
    return others.length > 0 ? { and: [first, ...others] } : first;
  },
};

/** The expression of conditions that are on no page; undefined where none of them has a value. */
export const buildWorkItemFilterExpressionFromConditions = (
  conditions: TWorkItemFilterCondition[]
): TWorkItemFilterExpression | undefined => {
  const expression = workItemFiltersAdapter.toExternal(conditions.map(createFilterCondition));
  return isEmpty(expression) ? undefined : expression;
};
