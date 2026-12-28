/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { ProjectPageIssues } from "../helpers/project-page-issues.store";
import type { ProjectViewIssuesFilter } from "./filter.store";

/** A project's view's page, as its route names it. */
type ProjectViewPage = Readonly<{ projectID: string; viewID: string }>;

/**
 * A project's view's page's list (P6a spec 2.5, R1): its project's list under the page's draft of the view, by the
 * view's id, a list of its own beside the project page's, whose preferences it neither reads nor changes.
 */
export class ProjectViewIssues extends ProjectPageIssues<ProjectViewPage, ProjectViewIssuesFilter> {
  protected override projectPage({ projectID, viewID }: ProjectViewPage) {
    return { projectID, preferencesID: viewID };
  }
}
