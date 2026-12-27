/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { ApiClient, ProjectIssueFilters } from "@nerve/api-client";
import { EIssuesStoreType } from "@nerve/types";
import { toProjectFilters } from "@/lib/issue-list/issue-filters";
import { ProjectPreferencesService } from "@/services/project/project-preferences.service";
import { PagePreferencesFilter } from "../helpers/page-preferences-filter.store";
import type { IIssueRootStore } from "../root.store";

/** The project page's preferences (`/me/projects/{id}/preferences`), by project id. */
export class ProjectIssuesFilter extends PagePreferencesFilter<ProjectIssueFilters> {
  constructor(rootIssueStore: IIssueRootStore, api: ApiClient) {
    super(rootIssueStore, new ProjectPreferencesService(api), toProjectFilters, EIssuesStoreType.PROJECT);
  }
}
