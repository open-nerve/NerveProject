/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */

// A tab's real stores over a fake nerve, with one workspace and its project, for the tests of what becomes of work items
// in them. What nerve gives of a work item is fake-issues.ts's, which a test of pure functions reads without the stores.

import type { Issue } from "@nerve/api-client";
import { rowParts } from "@/lib/issue-list/paged-groups.counters";
import { runInAction } from "mobx";
import { FakeNerve } from "@/lib/auth/fake-nerve";
import { loadProjects, projectOf } from "@/store/project/fake-projects";
import { RootStore } from "@/store/root.store";
import { loadWorkspaces, workspaceOf } from "@/store/workspace/fake-workspaces";
import { requestedIssue } from "./fake-issues";
import type { IssueListBinding } from "./helpers/issue-list-binding";

/** Real session stores and directory responses shared by issue HTTP behavior tests. */
export async function issueStoreTab() {
  const nerve = new FakeNerve();
  const api = nerve.client();
  const app = new RootStore(api);
  const workspace = workspaceOf("ws");
  const project = projectOf("A", workspace.id, { id: "A" });
  runInAction(() => {
    app.router.setQuery({ workspaceSlug: workspace.slug, projectId: project.id });
  });
  await loadWorkspaces(nerve, app.workspaceRoot, [workspace]);
  await loadProjects(nerve, app.projectRoot.project, workspace, [project]);
  nerve.calls.length = 0;
  return { app, nerve, api, workspace, project };
}

/**
 * Someone else has made the work item this, as a read of the tab's beside the lists' own tells it: those are to be read
 * again where that moved it.
 */
export function changedElsewhere({ app }: Awaited<ReturnType<typeof issueStoreTab>>, issue: Issue): void {
  app.issue.acceptListIssues([issue], app.issue.captureRead());
}

/** The list as a page has it that shows all of its groups or cells: what of it is due, and has it read. */
export function wholeView(list: IssueListBinding) {
  const visible = () => (list.value ? rowParts(list.value) : []);
  return {
    due: () => list.due(visible()),
    refreshStale: () => list.refreshStale(visible()),
    retryFailed: () => list.retryFailed(visible()),
  };
}

/** nerve deletes the work item and this tab's stores confirm it; whatever else is out stays out. */
export async function deletedIssue({ app, nerve }: Awaited<ReturnType<typeof issueStoreTab>>, id: string) {
  const root = app.issue;
  const sent = await requestedIssue(nerve, () => root.writes.deleteIssue(id, root.scope("ws", "A")), [
    "DELETE",
    `/api/v0/issues/${id}`,
  ]);
  sent.call.answer(new Response(null, { status: 204 }));
  await sent.promise;
}
