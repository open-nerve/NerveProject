/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */

// The tabs of the tests of the intake: real stores over a fake nerve, whose caller (u-me) nerve listed acme and beta and,
// for the writes, p-web. What nerve gives of the intake is fake-intake.ts's.

import type { IssueDetail, IssueListPage } from "@nerve/api-client";
import { FakeNerve, json } from "@/lib/auth/fake-nerve";
import type { ProjectIssueQuery } from "@/lib/issue-list/queries";
import { requestedIssue } from "@/store/issue/fake-issues";
import { acme, beta, detailOf } from "./fake-intake";
import { IssueListBinding } from "@/store/issue/helpers/issue-list-binding";
import { loadProjects, projectOf } from "@/store/project/fake-projects";
import { RootStore } from "@/store/root.store";
import { accountOf } from "@/store/member/fake-users";
import { seedAccount } from "@/store/user/fake-account";
import { loadWorkspaces } from "@/store/workspace/fake-workspaces";

/**
 * The intake store of a session whose caller, u-me, nerve listed acme and beta as his workspaces; the requests so far
 * forgotten.
 */
export async function intakeTab() {
  const nerve = new FakeNerve();
  const api = nerve.client();
  const app = new RootStore(api);
  await loadWorkspaces(nerve, app.workspaceRoot, [acme, beta]);
  await seedAccount(nerve, app.user, accountOf("me"));
  nerve.calls.length = 0;
  return { nerve, api, app, store: app.issue.intake };
}

/**
 * The intake store's tab (intakeTab) whose caller nerve also listed as an admin of p-web, in acme: the issue root's
 * writes reach the work items of p-web's intake, by its scope; the requests so far forgotten.
 */
export async function writesTab() {
  const tab = await intakeTab();
  const web = projectOf("WEB", acme.id);
  await loadProjects(tab.nerve, tab.app.projectRoot.project, acme, [web]);
  tab.nerve.calls.length = 0;
  return { ...tab, web, root: tab.app.issue, scope: tab.app.issue.scope(acme.slug, web.id) };
}

/** The tab of the writes of p-web's intake (writesTab). */
type WritesTab = Awaited<ReturnType<typeof writesTab>>;

/** The tab's issue root holds i-x as its detail (detailOf): in p-web's intake, pending, unless fields say otherwise. */
export function holdDetail(tab: WritesTab, fields: Partial<IssueDetail> = {}): IssueDetail {
  const detail = detailOf("x", fields);
  tab.root.issues.acceptRead(detail, tab.root.captureRead());
  return detail;
}

/** The tab's list of p-web's work items the query selects, as nerve gave page; the issue root holds it as each list. */
export async function loadProjectList(
  tab: WritesTab,
  query: ProjectIssueQuery,
  page: IssueListPage
): Promise<IssueListBinding> {
  const list = new IssueListBinding(tab.root, {
    scope: "project",
    workspaceSlug: acme.slug,
    workspaceID: acme.id,
    projectID: tab.web.id,
    query: { order_by: "sort_order", ...query },
  });
  const read = await requestedIssue(tab.nerve, () => list.fetchFirst(), [
    "GET",
    `/api/v0/projects/${tab.web.id}/issues`,
  ]);
  read.call.answer(json(200, page));
  await read.promise;
  return list;
}
