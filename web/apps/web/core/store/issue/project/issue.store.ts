/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { ProjectPageIssues } from "../helpers/project-page-issues.store";
import type { ProjectIssuesFilter } from "./filter.store";

/** The project's page's list, by the project: its project's under the page's preferences. */
export class ProjectIssues extends ProjectPageIssues<string, ProjectIssuesFilter> {
  protected override projectPage(projectID: string) {
    return { projectID, preferencesID: projectID };
  }
}
