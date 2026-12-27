/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { action, makeObservable, observable } from "mobx";
import { computedFn } from "mobx-utils";
// nerve imports
import type { EIssuesStoreType, TWorkItemFilterExpression, TWorkItemFilterProperty } from "@nerve/types";
// local imports
import type { TExpressionOptions } from "../rich-filters/filter";
import { FilterInstance } from "../rich-filters/filter";
import type { TWorkItemFilterCondition } from "./adapter";
import { buildWorkItemFilterExpressionFromConditions, workItemFiltersAdapter } from "./adapter";

/** The filters of a page of work items. */
export type IWorkItemFilterInstance = FilterInstance<TWorkItemFilterProperty, TWorkItemFilterExpression>;

type TWorkItemFilterKey = `${EIssuesStoreType}-${string}`;

type TGetOrCreateFilterParams = {
  entityId: string;
  entityType: EIssuesStoreType;
  expressionOptions?: TExpressionOptions<TWorkItemFilterExpression>;
  initialExpression?: TWorkItemFilterExpression;
  onExpressionChange?: (expression: TWorkItemFilterExpression) => void;
};

const keyOf = (entityType: EIssuesStoreType, entityId: string): TWorkItemFilterKey => `${entityType}-${entityId}`;

/** The filters of the pages of work items that are shown, each by its kind and the id of what it shows. */
export class WorkItemFilterStore {
  filters = new Map<TWorkItemFilterKey, IWorkItemFilterInstance>();

  constructor() {
    makeObservable(this, {
      filters: observable,
      getOrCreateFilter: action,
      deleteFilter: action,
    });
  }

  // ------------ computed functions ------------

  getFilter = computedFn((entityType: EIssuesStoreType, entityId: string): IWorkItemFilterInstance | undefined =>
    this.filters.get(keyOf(entityType, entityId))
  );

  // ------------ actions ------------

  /** The page's filters, made from the initial expression where it has none yet; its options and callback the given. */
  getOrCreateFilter = (params: TGetOrCreateFilterParams): IWorkItemFilterInstance => {
    const { entityType, entityId, expressionOptions, onExpressionChange } = params;
    const existingFilter = this.getFilter(entityType, entityId);
    if (existingFilter) {
      if (expressionOptions) existingFilter.updateExpressionOptions(expressionOptions);
      if (onExpressionChange) existingFilter.onExpressionChange = onExpressionChange;
      return existingFilter;
    }

    const newFilter: IWorkItemFilterInstance = new FilterInstance({ adapter: workItemFiltersAdapter, ...params });
    this.filters.set(keyOf(entityType, entityId), newFilter);
    return newFilter;
  };

  /**
   * Replaces a page's conditions, as a change of its filters.
   * @param conditions - The conditions: those without a value do not count, and none at all change nothing
   * @param fallbackFn - Saves them where the page is not shown, so has no filters here
   */
  updateFilterExpressionFromConditions = async (
    entityType: EIssuesStoreType,
    entityId: string,
    conditions: TWorkItemFilterCondition[],
    fallbackFn: (expression: TWorkItemFilterExpression) => Promise<void>
  ): Promise<void> => {
    const expression = buildWorkItemFilterExpressionFromConditions(conditions);
    if (!expression) return;
    const filter = this.getFilter(entityType, entityId);
    if (filter) filter.resetExpression(expression, false);
    else await fallbackFn(expression);
  };

  /** Gives a condition of a page its value, added where the page has none of its property by its operator. */
  updateFilterValueFromSidebar = (
    entityType: EIssuesStoreType,
    entityId: string,
    condition: TWorkItemFilterCondition
  ): void => {
    const filter = this.getFilter(entityType, entityId);
    const existing = filter?.findCondition(condition.property, condition.operator);
    if (existing) filter?.updateConditionValue(existing.id, condition.value);
    else filter?.addCondition(condition);
  };

  deleteFilter = (entityType: EIssuesStoreType, entityId: string): void => {
    this.filters.delete(keyOf(entityType, entityId));
  };
}
