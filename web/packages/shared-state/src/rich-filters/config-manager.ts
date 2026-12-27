/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { action, computed, makeObservable, observable } from "mobx";
import { computedFn } from "mobx-utils";
// nerve imports
import type { TFilterConfig, TFilterProperty } from "@nerve/types";
// local imports
import { FilterConfig } from "./config";

/**
 * What a list may be filtered by: the config of each property, which names it, its operators and their values.
 *
 * @template P - The filter property type extending TFilterProperty
 */
export class FilterConfigManager<P extends TFilterProperty> {
  /** Each property's config. */
  filterConfigs = new Map<P, FilterConfig<P>>();
  areConfigsReady = true;
  /** What each config was last registered from: the same again changes nothing, nor is told to who reads the config. */
  private registered = new Map<P, TFilterConfig<P>>();

  /**
   * @param appliedProperties - The properties the list is filtered by
   */
  constructor(private readonly appliedProperties: () => P[]) {
    makeObservable(this, {
      filterConfigs: observable,
      areConfigsReady: observable,
      allAvailableConfigs: computed,
      register: action,
      registerAll: action,
      setAreConfigsReady: action,
    });
  }

  /** The configs of what may be added: enabled, and not applied already unless it may be more than once. */
  get allAvailableConfigs(): FilterConfig<P>[] {
    const applied = new Set(this.appliedProperties());
    return [...this.filterConfigs.values()].filter(
      (config) => config.isEnabled && (config.allowMultipleFilters || !applied.has(config.id))
    );
  }

  getConfigByProperty = computedFn((property: P): FilterConfig<P> | undefined => this.filterConfigs.get(property));

  /** Registers a config: the property's own, if it has one, takes its values. */
  register = (config: TFilterConfig<P>): void => {
    if (this.registered.get(config.id) === config) return;
    this.registered.set(config.id, config);
    const existingConfig = this.filterConfigs.get(config.id);
    if (existingConfig) existingConfig.mutate(config);
    else this.filterConfigs.set(config.id, new FilterConfig(config));
  };

  registerAll = (configs: TFilterConfig<P>[]): void => {
    configs.forEach(this.register);
  };

  setAreConfigsReady = (value: boolean): void => {
    this.areConfigsReady = value;
  };
}
