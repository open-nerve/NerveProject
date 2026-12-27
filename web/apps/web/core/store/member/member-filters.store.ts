/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observable, runInAction } from "mobx";
// local imports
import type { IMemberFilters } from "./utils";

/** The filters and the order of the members' lists, each under the id of the workspace or the project it lists. */
export class MemberFiltersStore {
  private readonly held = observable.map<string, IMemberFilters>({}, { deep: false });

  getFilters = (id: string): IMemberFilters | undefined => this.held.get(id);

  updateFilters = (id: string, filters: Partial<IMemberFilters>): void =>
    runInAction(() => {
      this.held.set(id, { ...this.held.get(id), ...filters });
    });
}
