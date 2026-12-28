/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { ProjectIssueQuery } from "@/lib/issue-list/queries";
import type { IIssueRootStore } from "../root.store";
import type { IPagePreferencesFilter } from "./page-preferences-filter.store";
import { ProjectPageIssues } from "./project-page-issues.store";

/** The term of its project's list that makes the list a cycle's or a module's page's (P6b spec 2.2, 2.3). */
type PlanningPageTerm = Extract<keyof ProjectIssueQuery, "cycle_id" | "module_id">;
/** A cycle's or a module's page, as its route params name it: the project, and the cycle or module it shows. */
export type PlanningPage = Readonly<{ projectID: string; entityID: string }>;

/**
 * A cycle's or a module's page's list (P5b spec 2.1, 2.5; P6b spec 2.2): its project's list under the page's own
 * preferences (by the cycle's or module's id) and the page's term with that id, so each cycle or module has its own
 * binding.
 */
export class PlanningPageIssues extends ProjectPageIssues<PlanningPage, IPagePreferencesFilter> {
  constructor(
    rootIssueStore: IIssueRootStore,
    issueFilterStore: IPagePreferencesFilter,
    private readonly term: PlanningPageTerm
  ) {
    super(rootIssueStore, issueFilterStore);
  }
  protected override projectPage({ projectID, entityID }: PlanningPage) {
    return { projectID, preferencesID: entityID, terms: { [this.term]: [entityID] } };
  }
}
