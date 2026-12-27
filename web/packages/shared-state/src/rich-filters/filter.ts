/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { isEqual } from "lodash-es";
import { action, computed, makeObservable, observable, toJS } from "mobx";
// nerve imports
import type {
  IFilterAdapter,
  SingleOrArray,
  TExternalFilter,
  TFilterCondition,
  TFilterConditionPayload,
  TFilterProperty,
  TFilterValue,
  TSupportedOperators,
} from "@nerve/types";
import { areSameConditions, createFilterCondition, hasValidValue } from "@nerve/utils";
// local imports
import { FilterConfigManager } from "./config-manager";

/** Saves the filters as a view: offered while they hold a condition. */
export type TSaveViewOptions<E extends TExternalFilter> = {
  label?: string;
  onViewSave: (expression: E) => void | Promise<void>;
  isDisabled?: boolean;
};

/** Saves the filters to the view they are of: offered while they, or what else the page keeps of it, have changed. */
export type TUpdateViewOptions<E extends TExternalFilter> = {
  label?: string;
  hasAdditionalChanges?: boolean;
  onViewUpdate: (expression: E) => void | Promise<void>;
  isDisabled?: boolean;
};

/** What a page offers to do with its filters. */
export type TExpressionOptions<E extends TExternalFilter> = {
  saveViewOptions?: TSaveViewOptions<E>;
  updateViewOptions?: TUpdateViewOptions<E>;
};

type TFilterParams<P extends TFilterProperty, E extends TExternalFilter> = {
  adapter: IFilterAdapter<P, E>;
  expressionOptions?: TExpressionOptions<E>;
  initialExpression?: E;
  onExpressionChange?: (expression: E) => void;
};

/**
 * The filters of a list: its conditions, all of which what it shows meets, as the filters row draws and changes them.
 * Each change of what they filter is told to the page (onExpressionChange), in the format it saves them in (the
 * adapter's); a condition without a value yet filters nothing, so nothing of it is told.
 * @template P - The filter property type extending TFilterProperty
 * @template E - The external filter type extending TExternalFilter
 */
export class FilterInstance<P extends TFilterProperty, E extends TExternalFilter> {
  /** The conditions, in the order they were added. */
  allConditions: TFilterCondition<P>[];
  /** Those last saved, by which it knows a change. */
  savedConditions: TFilterCondition<P>[];
  /** Whether the filters row shows: from the start where there is something in it. */
  isVisible: boolean;
  expressionOptions: TExpressionOptions<E>;
  onExpressionChange?: (expression: E) => void;
  readonly adapter: IFilterAdapter<P, E>;
  readonly configManager: FilterConfigManager<P>;

  constructor(params: TFilterParams<P, E>) {
    this.adapter = params.adapter;
    this.allConditions = this.adapter.toInternal(params.initialExpression as E);
    this.savedConditions = toJS(this.allConditions);
    this.isVisible = this.hasActiveFilters;
    this.expressionOptions = params.expressionOptions ?? {};
    this.onExpressionChange = params.onExpressionChange;
    this.configManager = new FilterConfigManager<P>(() => this.allConditions.map((condition) => condition.property));

    makeObservable(this, {
      // observables
      allConditions: observable,
      savedConditions: observable,
      isVisible: observable,
      expressionOptions: observable.struct,
      // computed
      hasActiveFilters: computed,
      hasChanges: computed,
      saveViewOptions: computed,
      updateViewOptions: computed,
      canSaveView: computed,
      canUpdateView: computed,
      // actions
      toggleVisibility: action,
      resetExpression: action,
      markSaved: action,
      addCondition: action,
      updateConditionProperty: action,
      updateConditionOperator: action,
      updateConditionValue: action,
      removeCondition: action,
      clearFilters: action,
      updateExpressionOptions: action,
    });
  }

  // ------------ computed ------------

  /** Whether any of the conditions filters the list. */
  get hasActiveFilters(): boolean {
    return this.allConditions.some((condition) => hasValidValue(condition.value));
  }

  /** Whether they filter it otherwise than those saved. */
  get hasChanges(): boolean {
    return !areSameConditions(this.savedConditions, this.allConditions);
  }

  get saveViewOptions(): TSaveViewOptions<E> | undefined {
    return this.expressionOptions.saveViewOptions;
  }

  get updateViewOptions(): TUpdateViewOptions<E> | undefined {
    return this.expressionOptions.updateViewOptions;
  }

  get canSaveView(): boolean {
    return this.hasActiveFilters && !!this.saveViewOptions && !this.saveViewOptions.isDisabled;
  }

  get canUpdateView(): boolean {
    return (
      !!this.updateViewOptions &&
      (this.hasChanges || !!this.updateViewOptions.hasAdditionalChanges) &&
      !this.updateViewOptions.isDisabled
    );
  }

  /** The first condition of the property by the operator: read in an observer, it follows the conditions. */
  findCondition(property: P, operator: TSupportedOperators): TFilterCondition<P> | undefined {
    return this.allConditions.find((condition) => condition.property === property && condition.operator === operator);
  }

  // ------------ actions ------------

  /** Shows the filters row, or hides it: the other of what it does, unless said. */
  toggleVisibility = (isVisible = !this.isVisible): void => {
    this.isVisible = isVisible;
  };

  /**
   * Replaces the conditions, and tells the page.
   * @param expression - The external expression to take them from
   * @param isSaved - Whether they are the saved ones too, from now on; else they are a change of those
   */
  resetExpression = (expression: E, isSaved = true): void => {
    this.allConditions = this.adapter.toInternal(expression);
    if (isSaved) this.markSaved();
    this.notifyChange();
  };

  /**
   * Takes the conditions for the saved ones, telling no one: what the server answered the save with, where it is given.
   * An answer that filters alike leaves the conditions as they are, for the control in use in one keeps the focus.
   */
  markSaved = (answer?: E): void => {
    if (answer) {
      const conditions = this.adapter.toInternal(answer);
      if (!areSameConditions(this.allConditions, conditions)) this.allConditions = conditions;
    }
    this.savedConditions = toJS(this.allConditions);
  };

  addCondition = (condition: TFilterConditionPayload<P>): void => {
    this.allConditions.push(createFilterCondition(condition));
    if (hasValidValue(condition.value)) this.notifyChange();
  };

  /** Makes a condition one of another property, its value to be given anew. */
  updateConditionProperty = (conditionId: string, property: P, operator: TSupportedOperators): void => {
    const condition = this.conditionById(conditionId);
    if (!condition) return;
    Object.assign(condition, { property, operator, value: undefined });
    this.notifyChange();
  };

  /** Changes a condition's operator: its value stays where both operators take one of the same kind. */
  updateConditionOperator = (conditionId: string, operator: TSupportedOperators): void => {
    const condition = this.conditionById(conditionId);
    if (!condition) return;
    const hadValue = hasValidValue(condition.value);
    const config = this.configManager.getConfigByProperty(condition.property);
    if (config?.getOperatorConfig(condition.operator)?.type !== config?.getOperatorConfig(operator)?.type)
      condition.value = undefined;
    condition.operator = operator;
    if (hadValue) this.notifyChange();
  };

  /** Changes a condition's value, or takes the condition out where that is none. */
  updateConditionValue = (conditionId: string, value: SingleOrArray<TFilterValue>): void => {
    const condition = this.conditionById(conditionId);
    if (!condition) return;
    if (!hasValidValue(value)) {
      this.removeCondition(conditionId);
      return;
    }
    if (isEqual(toJS(condition.value), value)) return;
    condition.value = value;
    this.notifyChange();
  };

  removeCondition = (conditionId: string): void => {
    const removed = this.conditionById(conditionId);
    if (!removed) return;
    this.allConditions = this.allConditions.filter((condition) => condition !== removed);
    if (hasValidValue(removed.value)) this.notifyChange();
  };

  clearFilters = (): void => {
    const hadActiveFilters = this.hasActiveFilters;
    this.allConditions = [];
    if (hadActiveFilters) this.notifyChange();
  };

  /** Saves the conditions as a view, where the page offers it. */
  saveView = async (): Promise<void> => {
    if (this.canSaveView) await this.saveViewOptions?.onViewSave(this.expression);
  };

  /** Saves them to their view, where the page offers it: once it has, they are the saved ones. */
  updateView = async (): Promise<void> => {
    if (!this.canUpdateView) return;
    await this.updateViewOptions?.onViewUpdate(this.expression);
    this.markSaved();
  };

  /** Takes what the page offers now, of what it names. */
  updateExpressionOptions = (options: TExpressionOptions<E>): void => {
    this.expressionOptions = { ...this.expressionOptions, ...options };
  };

  // ------------ private helpers ------------

  private get expression(): E {
    return this.adapter.toExternal(this.allConditions);
  }

  private conditionById(conditionId: string): TFilterCondition<P> | undefined {
    return this.allConditions.find((condition) => condition.id === conditionId);
  }

  private notifyChange(): void {
    this.onExpressionChange?.(this.expression);
  }
}
