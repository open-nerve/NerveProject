/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { action, computed, makeObservable, observable } from "mobx";
import { computedFn } from "mobx-utils";
// nerve imports
import type {
  TSupportedOperators,
  TFilterConfig,
  TFilterProperty,
  TFilterValue,
  SingleOrArray,
  TOperatorSpecificConfigs,
} from "@nerve/types";
import { FILTER_FIELD_TYPE } from "@nerve/types";

export class FilterConfig<P extends TFilterProperty> implements TFilterConfig<P> {
  // observables
  id: TFilterConfig<P>["id"];
  label: TFilterConfig<P>["label"];
  icon?: TFilterConfig<P>["icon"];
  isEnabled: TFilterConfig<P>["isEnabled"];
  supportedOperatorConfigsMap: TFilterConfig<P>["supportedOperatorConfigsMap"];
  allowMultipleFilters: TFilterConfig<P>["allowMultipleFilters"];

  /**
   * Creates a new FilterConfig instance.
   * @param params - The parameters for the filter config.
   */
  constructor(params: TFilterConfig<P>) {
    this.id = params.id;
    this.label = params.label;
    this.icon = params.icon;
    this.isEnabled = params.isEnabled;
    this.supportedOperatorConfigsMap = params.supportedOperatorConfigsMap;
    this.allowMultipleFilters = params.allowMultipleFilters;

    makeObservable(this, {
      id: observable,
      label: observable,
      icon: observable,
      isEnabled: observable,
      supportedOperatorConfigsMap: observable,
      allowMultipleFilters: observable,
      // computed
      allEnabledSupportedOperators: computed,
      firstOperator: computed,
      // actions
      mutate: action,
    });
  }

  // ------------ computed ------------

  /**
   * Returns all supported operators.
   * @returns All supported operators.
   */
  get allEnabledSupportedOperators(): TSupportedOperators[] {
    return Array.from(this.supportedOperatorConfigsMap.entries())
      .filter(([, operatorConfig]) => operatorConfig.isOperatorEnabled)
      .map(([operator]) => operator);
  }

  /**
   * Returns the first operator.
   * @returns The first operator.
   */
  get firstOperator(): TSupportedOperators | undefined {
    return this.allEnabledSupportedOperators[0];
  }

  // ------------ computed functions ------------

  /**
   * Returns the operator config.
   * @param operator - The operator.
   * @returns The operator config.
   */
  getOperatorConfig = computedFn(
    (operator: TSupportedOperators): TOperatorSpecificConfigs[keyof TOperatorSpecificConfigs] | undefined =>
      this.supportedOperatorConfigsMap.get(operator)
  );

  /**
   * Returns the operator for a value.
   * @param value - The value.
   * @returns The operator for the value.
   */
  getDisplayOperatorByValue = computedFn(
    (operator: TSupportedOperators, value: SingleOrArray<TFilterValue>): TSupportedOperators => {
      const operatorConfig = this.getOperatorConfig(operator);
      if (operatorConfig?.type === FILTER_FIELD_TYPE.MULTI_SELECT && (Array.isArray(value) ? value.length : 0) <= 1) {
        return operatorConfig.singleValueOperator;
      }
      return operator;
    }
  );

  // ------------ actions ------------

  /**
   * Mutates the config.
   * @param updates - The updates to apply to the config.
   */
  mutate = (updates: Partial<TFilterConfig<P>>): void => {
    Object.assign(this, updates);
  };
}
