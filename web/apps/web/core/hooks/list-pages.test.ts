/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// To whom the list of each kind of page opens, by the roles nerve gave a tab's stores. Here alone is it said for every
// kind and every role: that a page asks before it reads is said once for each of what reads (use-issue-list-mount,
// use-issues-actions).
import { beforeEach, expect, it, vi } from "vitest";
import { EIssuesStoreType, type TListPageType } from "@nerve/types";
import type { Role } from "@/lib/permissions";
import { issueStoreTab } from "@/store/issue/fake-issue-tab";
import { loadProjects } from "@/store/project/fake-projects";
import { loadWorkspaces } from "@/store/workspace/fake-workspaces";
import { LIST_PAGE_TYPES, mayReadList } from "./list-pages";

const ALL: Role[] = [5, 15, 20];
const BUT_GUESTS: Role[] = [15, 20];
/** Whose role opens it, the workspace's or the project's, and which roles do. */
const OPENS: Record<TListPageType, ["workspace" | "project", Role[]]> = {
  [EIssuesStoreType.PROJECT]: ["project", ALL],
  [EIssuesStoreType.CYCLE]: ["project", ALL],
  [EIssuesStoreType.MODULE]: ["project", ALL],
  [EIssuesStoreType.PROJECT_VIEW]: ["project", ALL],
  [EIssuesStoreType.ARCHIVED]: ["project", BUT_GUESTS],
  [EIssuesStoreType.GLOBAL]: ["workspace", ALL],
  [EIssuesStoreType.PROFILE]: ["workspace", BUT_GUESTS],
};

beforeEach(() => vi.useFakeTimers());

it.each(LIST_PAGE_TYPES.flatMap((type) => [undefined, ...ALL].map((role) => [type, OPENS[type][0], role] as const)))(
  "the list of a page of the kind %s, for the %s's role %s",
  async (type, whose, role) => {
    const { app, nerve, workspace, project } = await issueStoreTab();
    // where the project's role is asked for he is the workspace's member; where the workspace's is, of no project
    const inWorkspace = whose === "workspace" ? role : 15;
    const inProject = whose === "project" ? role : undefined;
    await loadWorkspaces(nerve, app.workspaceRoot, inWorkspace ? [{ ...workspace, role: inWorkspace }] : []);
    await loadProjects(nerve, app.projectRoot.project, workspace, [{ ...project, member_role: inProject ?? null }]);
    const opens = mayReadList(type, app.user.permission, { workspaceSlug: "ws", projectId: "A" });
    expect(opens).toBe(role !== undefined && OPENS[type][1].includes(role));
    app.dispose();
  }
);

it("no list opens at an address that names no workspace, whatever his role", async () => {
  const { app } = await issueStoreTab();
  expect(LIST_PAGE_TYPES.filter((type) => mayReadList(type, app.user.permission, { projectId: "A" }))).toEqual([]);
  app.dispose();
});
