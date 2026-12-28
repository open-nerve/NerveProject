/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { ProjectPageIssues } from "../helpers/project-page-issues.store";
import type { ArchivedIssuesFilter } from "./filter.store";

/** A project's archive's list, by the project. */
export class ArchivedIssues extends ProjectPageIssues<string, ArchivedIssuesFilter> {
  override viewFlags = { enableQuickAdd: false, enableIssueCreation: false, enableInlineEditing: false };
  protected override projectPage(projectID: string) {
    return { projectID, preferencesID: projectID, terms: { archived: true } };
  }
}
