/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// The intake as nerve gives it, for the tests of the intake store and its readers (P5a spec 2.3): the counts, rows, pages
// and details nerve answers, the requests of the intake, the filters the intake page opens with, and the fetches that
// load a workspace's counts or a project's list into a store. The tabs to load them in are fake-intake-tab.ts's.

import type { IntakeCountList, IntakeIssue, IntakeIssuePage, IssueDetail, Workspace } from "@nerve/api-client";
import { FakeNerve, answered } from "@/lib/auth/fake-nerve";
import { issueOf } from "@/store/issue/fake-issues";
import { IssueListBinding } from "@/store/issue/helpers/issue-list-binding";
import type { IntakeFilters } from "@/lib/intake/filters";
import type { IIntakeStore } from "@/store/issue/intake/intake.store";
import { workspaceOf } from "@/store/workspace/fake-workspaces";

export const acme = workspaceOf("acme");
export const beta = workspaceOf("beta");

/**
 * The pending work items of a workspace's intakes as nerve counts them: one count for each project pending names, by
 * its id, in id order.
 */
export const countsOf = (pending: Record<string, number>): IntakeCountList => ({
  data: Object.entries(pending)
    .toSorted(([a], [b]) => a.localeCompare(b))
    .map(([projectId, count]) => ({ project_id: projectId, pending: count })),
});

/**
 * A work item of p-web's intake in acme (id-acme) as nerve lists it, its id and its name named by name: pending,
 * unless fields say so.
 */
export const intakeIssueOf = (name: string, fields: Partial<IntakeIssue> = {}): IntakeIssue => ({
  ...issueOf(`i-${name}`, "p-web", "id-acme"),
  name,
  intake: { status: "pending", snoozed_till: null, duplicate_to_id: null },
  ...fields,
});

/**
 * A work item of p-web's intake in acme as its detail answers it: its row (intakeIssueOf), with its HTML and the
 * caller's subscription, which a list's row does not carry, unless fields say otherwise.
 */
export const detailOf = (name: string, fields: Partial<IssueDetail> = {}): IssueDetail => ({
  ...intakeIssueOf(name),
  description_html: `<p>${name}</p>`,
  is_subscribed: false,
  ...fields,
});

/**
 * A page of a project's intake as nerve lists it: the last unless a cursor follows it; its total, the number its
 * filters select, the number of its rows unless given.
 */
export const pageOf = (
  data: IntakeIssue[],
  nextCursor: string | null = null,
  total = data.length
): IntakeIssuePage => ({
  total,
  data,
  next_cursor: nextCursor,
});

/** The request of a workspace's pending counts, by its slug. */
export const countsPath = (workspace: Pick<Workspace, "slug">) => `/api/v0/workspaces/${workspace.slug}/intake-counts`;
/** The request of a project's intake list, by its id. */
export const listPath = (projectId: string) => `/api/v0/projects/${projectId}/intake-issues`;

/** The open tab as the intake page opens it: the pending, newest first. */
export const open: IntakeFilters = {
  tab: "open",
  statuses: ["pending"],
  priorities: [],
  assignees: [],
  creators: [],
  labels: [],
  order: "-created_at",
};
/** The open tab with the snoozed too. */
export const snoozedToo: IntakeFilters = { ...open, statuses: ["pending", "snoozed"] };

/** What a list of work items shows: its total and, by group, the group's total and its rows. */
export const shownList = (list: IssueListBinding) => ({
  total: list.value?.total,
  groups: [...(list.value?.groups ?? [])].map(([key, group]) => [key, group.total, group.rows.map((row) => row.id)]),
});

/** The store fetches the workspace's counts, and nerve gives counts. */
export function loadCounts(nerve: FakeNerve, store: IIntakeStore, workspace: Workspace, counts: IntakeCountList) {
  return answered(nerve, () => store.fetchCounts(workspace), ["GET", countsPath(workspace)], counts, "the counts");
}

/** The store fetches the first page of the project's intake the filters select, and nerve gives page. */
export function loadList(
  nerve: FakeNerve,
  store: IIntakeStore,
  projectId: string,
  filters: IntakeFilters,
  page: IntakeIssuePage
) {
  const fetch = () => store.fetchList(projectId, filters);
  return answered(nerve, fetch, ["GET", listPath(projectId)], page, "the list");
}
