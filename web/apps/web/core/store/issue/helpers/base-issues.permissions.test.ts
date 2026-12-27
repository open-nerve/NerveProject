/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// What the caller may see changes while a list shows, or is being read: neither what was read before nor the answer to a
// read sent before is his any more, and other lists go on.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { json, problem } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { loadProject, loadProjects, projectOf } from "@/store/project/fake-projects";
import { loadWorkspaces, workspaceOf } from "@/store/workspace/fake-workspaces";
import { issuePageOf, listIssue, requestedIssue, wholeView } from "../fake-issues";
import { loadProjectPage, projectPageTab } from "./fake-project-page";

vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: {}, publicClient: {} }));
const binding = vi.hoisted(() => ({ app: undefined as unknown }));
vi.mock("@/hooks/store/store-context", () => ({
  get rootStore() {
    return binding.app;
  },
}));
let app: Awaited<ReturnType<typeof projectPageTab>>["app"];
let nerve: Awaited<ReturnType<typeof projectPageTab>>["nerve"];
const ws = workspaceOf("ws");
const project = projectOf("A", ws.id, { id: "A" });
beforeEach(async () => {
  vi.useFakeTimers();
  ({ app, nerve } = await projectPageTab());
  binding.app = app;
});
afterEach(() => {
  app.dispose();
  vi.useRealTimers();
});
const load = () => loadProjectPage({ app, nerve });

it("losing one project during its list read does not clear another project's list", async () => {
  const b = projectOf("B", ws.id, { id: "B" });
  await loadProjects(nerve, app.projectRoot.project, ws, [project, b]);
  const other = await requestedIssue(nerve, () => app.issue.projectIssues.fetchIssues("ws", "B", { limit: 10 }), [
    "GET",
    "/api/v0/projects/B/issues",
  ]);
  other.call.answer(json(200, issuePageOf([listIssue("other", 1, { project_id: "B" })])));
  await other.promise;
  const retained = app.issue.projectIssues.currentList!;
  const gone = await requestedIssue(nerve, () => app.issue.projectIssues.fetchIssues("ws", "A", { limit: 10 }), [
    "GET",
    "/api/v0/projects/A/issues",
  ]);
  await loadProjects(nerve, app.projectRoot.project, ws, [b]);
  gone.call.answer(json(200, issuePageOf([listIssue("old", 1)])));
  await gone.promise;
  expect(app.issue.projectIssues.groups).toBeUndefined();
  expect(retained.reconciled.value?.groups.get("")?.rows.map((row) => row.id)).toEqual(["other"]);
  expect(app.issue.issues.held("old")).toBeUndefined();
});

it.each(([5, 15, 20] as const).flatMap((role) => [false, true].map((detail) => ({ role, detail }))))(
  "R06 project directory absence invalidates even a previously loaded detail (detail=$detail role=$role)",
  async ({ detail, role }) => {
    const privateProject = { ...project, network: 0 as const, member_role: role };
    const otherProject = projectOf("B", ws.id, { id: "B" });
    await loadProjects(nerve, app.projectRoot.project, ws, [privateProject, otherProject]);
    if (detail) await loadProject(nerve, app.projectRoot.project, privateProject);
    await load();
    expect(app.issue.issues.getIssueById("a")?.id).toBe("a");
    const token = app.issue.captureRead();
    const delayed = await requestedIssue(nerve, () => app.issue.projectIssues.fetchIssues("ws", "A", { limit: 10 }), [
      "GET",
      "/api/v0/projects/A/issues",
    ]);
    // A complete, newer directory no longer contains the private project after the caller loses membership.
    await loadProjects(nerve, app.projectRoot.project, ws, [otherProject]);
    expect.soft(app.projectRoot.project.getProjectById("A")).toBeUndefined();
    expect.soft(app.issue.isReadCurrent(token, ["A"], ws.id)).toBe(false);
    expect.soft(app.issue.issues.getIssueById("a")).toBeUndefined();
    expect.soft(app.issue.projectIssues.groups).toBeUndefined();
    delayed.call.answer(json(200, issuePageOf([listIssue("old", 1)])));
    await delayed.promise;
    expect.soft(app.issue.issues.held("old")).toBeUndefined();
    expect.soft(app.issue.projectIssues.groups).toBeUndefined();
  }
);

it("workspace admin with project guest observes the guest visibility switch and hides held data until a new page", async () => {
  const admin = { ...ws, role: 20 as const };
  const guest = projectOf("A", ws.id, { id: "A", member_role: 5, guest_view_all_features: true });
  await loadWorkspaces(nerve, app.workspaceRoot, [admin]);
  await loadProjects(nerve, app.projectRoot.project, admin, [guest]);
  await loadProject(nerve, app.projectRoot.project, guest);
  const first = await requestedIssue(nerve, () => app.issue.projectIssues.fetchIssues("ws", "A", { limit: 10 }), [
    "GET",
    "/api/v0/projects/A/issues",
  ]);
  first.call.answer(json(200, issuePageOf([listIssue("held", 1)])));
  await first.promise;
  const old = await requestedIssue(nerve, () => app.issue.projectIssues.fetchIssues("ws", "A", { limit: 10 }), [
    "GET",
    "/api/v0/projects/A/issues",
  ]);
  await loadProjects(nerve, app.projectRoot.project, admin, [{ ...guest, guest_view_all_features: false }]);
  expect.soft(app.issue.issues.getIssueById("held")).toBeUndefined();
  expect.soft(app.issue.projectIssues.groups).toBeUndefined();
  old.call.answer(json(200, issuePageOf([listIssue("old", 2)])));
  await old.promise;
  expect.soft(app.issue.issues.held("old")).toBeUndefined();
  expect.soft(app.issue.projectIssues.total).toBeUndefined();
  const fresh = await requestedIssue(nerve, () => app.issue.projectIssues.fetchIssues("ws", "A", { limit: 10 }), [
    "GET",
    "/api/v0/projects/A/issues",
  ]);
  fresh.call.answer(json(200, issuePageOf([listIssue("fresh", 3)])));
  await fresh.promise;
  expect(app.issue.projectIssues.getIssueIds()).toEqual(["fresh"]);
});

it("R06 refreshing an unchanged permission signature does not invalidate an in-flight list", async () => {
  await loadProject(nerve, app.projectRoot.project, project);
  const read = await requestedIssue(nerve, () => app.issue.projectIssues.fetchIssues("ws", "A", { limit: 10 }), [
    "GET",
    "/api/v0/projects/A/issues",
  ]);
  await loadProjects(nerve, app.projectRoot.project, ws, [{ ...project, name: "renamed" }]);
  read.call.answer(json(200, issuePageOf([listIssue("valid", 1)])));
  await read.promise;
  expect(app.issue.projectIssues.getIssueIds()).toEqual(["valid"]);
});

it("workspace role change leaves a project's unchanged effective read scope valid", async () => {
  const read = await requestedIssue(nerve, () => app.issue.projectIssues.fetchIssues("ws", "A", { limit: 10 }), [
    "GET",
    "/api/v0/projects/A/issues",
  ]);
  await loadWorkspaces(nerve, app.workspaceRoot, [{ ...ws, role: 5 }]);
  read.call.answer(json(200, issuePageOf([listIssue("visible", 1)])));
  await read.promise;
  expect(app.issue.projectIssues.getIssueIds()).toEqual(["visible"]);
});

it("member pages invalidate only the covered project set, retaining an unrelated project's whole response", async () => {
  const { IssueListBinding } = await import("./issue-list-binding");
  const b = projectOf("B", ws.id, { id: "B" });
  await loadProjects(nerve, app.projectRoot.project, ws, [project, b]);
  const member = (ids?: string[]) =>
    new IssueListBinding(app.issue, {
      scope: "member",
      workspaceSlug: "ws",
      workspaceID: ws.id,
      userID: "actor",
      query: { relation: "assigned", project_id: ids, limit: 10 },
    });
  const aList = member(["A"]),
    bList = member(["B"]),
    all = member();
  const a = await requestedIssue(nerve, () => aList.fetchFirst(), [
    "GET",
    "/api/v0/workspaces/ws/members/actor/issues",
  ]);
  const bb = await requestedIssue(nerve, () => bList.fetchFirst(), [
    "GET",
    "/api/v0/workspaces/ws/members/actor/issues",
  ]);
  const both = await requestedIssue(nerve, () => all.fetchFirst(), [
    "GET",
    "/api/v0/workspaces/ws/members/actor/issues",
  ]);
  await loadProjects(nerve, app.projectRoot.project, ws, [b]);
  a.call.answer(json(200, issuePageOf([listIssue("a", 1)])));
  bb.call.answer(json(200, issuePageOf([listIssue("b", 1, { project_id: "B" })])));
  both.call.answer(json(200, issuePageOf([listIssue("a2", 2), listIssue("b2", 2, { project_id: "B" })])));
  await Promise.all([a.promise, bb.promise, both.promise]);
  expect(aList.value).toBeUndefined();
  expect(all.value).toBeUndefined();
  expect(bList.group()?.rows.map((row) => row.id)).toEqual(["b"]);
  expect(app.issue.issues.held("a")).toBeUndefined();
  expect(app.issue.issues.held("a2")).toBeUndefined();
  expect(app.issue.issues.held("b2")).toBeUndefined();
});

it("R06 member part after project permission loss cannot replace rows or total of the old page", async () => {
  await loadProject(nerve, app.projectRoot.project, project);
  const { IssueListBinding } = await import("./issue-list-binding");
  const member = new IssueListBinding(app.issue, {
    scope: "member",
    workspaceSlug: "ws",
    workspaceID: ws.id,
    userID: "actor",
    query: { relation: "assigned", group_by: "project_id", limit: 10 },
  });
  const first = await requestedIssue(nerve, () => member.fetchFirst(), [
    "GET",
    "/api/v0/workspaces/ws/members/actor/issues",
  ]);
  first.call.answer(
    json(200, { total: 2, groups: [{ key: "A", total: 2, data: [listIssue("first", 1)], next_cursor: "next" }] })
  );
  await first.promise;
  const part = await requestedIssue(nerve, () => member.fetchNext("A"), [
    "GET",
    "/api/v0/workspaces/ws/members/actor/issues",
  ]);
  await loadProjects(nerve, app.projectRoot.project, ws, []);
  part.call.answer(json(200, { total: 2, data: [listIssue("old", 2)], next_cursor: null }));
  await part.promise;
  expect(member.value).toBeUndefined();
  expect(member.group("A")).toBeUndefined();
  expect(app.issue.issues.held("old")).toBeUndefined();
});

it("permission loss during post-page verification cannot re-expose the invalidated page", async () => {
  let release!: () => void;
  let started = false;
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  const drain = vi.spyOn(app.issue.verification, "drain").mockImplementation(async () => {
    started = true;
    await wait;
  });
  try {
    const read = await requestedIssue(nerve, () => app.issue.projectIssues.fetchIssues("ws", "A", { limit: 10 }), [
      "GET",
      "/api/v0/projects/A/issues",
    ]);
    read.call.answer(json(200, issuePageOf([listIssue("old", 1)])));
    await until(() => started, "verification drain");
    await loadProjects(nerve, app.projectRoot.project, ws, []);
    release();
    await read.promise;
    expect(app.issue.projectIssues.groups).toBeUndefined();
    expect(app.issue.issues.getIssueById("old")).toBeUndefined();
  } finally {
    release();
    drain.mockRestore();
  }
});

it("workspace loss drops its own page without invalidating an unrelated workspace", async () => {
  const { IssueListBinding } = await import("./issue-list-binding");
  const otherWorkspace = workspaceOf("other");
  const otherProject = projectOf("B", otherWorkspace.id, { id: "B" });
  await loadWorkspaces(nerve, app.workspaceRoot, [ws, otherWorkspace]);
  await loadProjects(nerve, app.projectRoot.project, otherWorkspace, [otherProject]);
  const a = new IssueListBinding(app.issue, {
    scope: "project",
    workspaceSlug: "ws",
    workspaceID: ws.id,
    projectID: "A",
    query: { limit: 10 },
  });
  const b = new IssueListBinding(app.issue, {
    scope: "project",
    workspaceSlug: "other",
    workspaceID: otherWorkspace.id,
    projectID: "B",
    query: { limit: 10 },
  });
  const old = await requestedIssue(nerve, () => a.fetchFirst(), ["GET", "/api/v0/projects/A/issues"]);
  const other = await requestedIssue(nerve, () => b.fetchFirst(), ["GET", "/api/v0/projects/B/issues"]);
  await loadWorkspaces(nerve, app.workspaceRoot, [otherWorkspace]);
  old.call.answer(json(200, issuePageOf([listIssue("old", 1)])));
  other.call.answer(
    json(200, issuePageOf([listIssue("other", 1, { project_id: "B", workspace_id: otherWorkspace.id })]))
  );
  await Promise.all([old.promise, other.promise]);
  expect(a.value).toBeUndefined();
  expect(b.group()?.rows.map((row) => row.id)).toEqual(["other"]);
  expect(app.issue.issues.held("old")).toBeUndefined();
});

it("project member changing to guest invalidates an old answer although both roles can read", async () => {
  const old = await requestedIssue(nerve, () => app.issue.projectIssues.fetchIssues("ws", "A", { limit: 10 }), [
    "GET",
    "/api/v0/projects/A/issues",
  ]);
  await loadProjects(nerve, app.projectRoot.project, ws, [
    { ...project, member_role: 5, guest_view_all_features: true },
  ]);
  old.call.answer(json(200, issuePageOf([listIssue("old", 1)])));
  await old.promise;
  expect(app.issue.issues.held("old")).toBeUndefined();
  expect(app.issue.projectIssues.groups).toBeUndefined();
  const fresh = await requestedIssue(nerve, () => app.issue.projectIssues.fetchIssues("ws", "A", { limit: 10 }), [
    "GET",
    "/api/v0/projects/A/issues",
  ]);
  fresh.call.answer(json(200, issuePageOf([listIssue("guest-visible", 2)])));
  await fresh.promise;
  expect(app.issue.projectIssues.getIssueIds()).toEqual(["guest-visible"]);
});

it("R06 permission recovery leaves no obsolete failed part to retry: the page reads the whole list", async () => {
  await loadProject(nerve, app.projectRoot.project, project);
  await load();
  const next = await requestedIssue(nerve, () => app.issue.projectIssues.fetchNextIssues("ws", "A", "B"), [
    "GET",
    "/api/v0/projects/A/issues",
  ]);
  next.call.answer(problem(403, "forbidden"));
  await expect(next.promise).rejects.toBeDefined();
  const list = app.issue.projectIssues.currentList!;
  expect(list.error).toBeDefined();
  await loadProjects(nerve, app.projectRoot.project, ws, []);
  await loadProjects(nerve, app.projectRoot.project, ws, [project]);
  expect.soft(list.error).toBeUndefined();
  const asked = nerve.calls.length;
  await wholeView(list).retryFailed();
  expect(nerve.calls).toHaveLength(asked);
  const read = await requestedIssue(nerve, () => list.fetchFirst(), ["GET", "/api/v0/projects/A/issues"]);
  read.call.answer(json(200, issuePageOf([listIssue("new", 1)])));
  await read.promise;
  expect(app.issue.projectIssues.getIssueIds()).toEqual(["new"]);
});

it("losing permission ends the invalidated list loader without waiting for its old response", async () => {
  const read = await requestedIssue(nerve, () => app.issue.projectIssues.fetchIssues("ws", "A", { limit: 10 }), [
    "GET",
    "/api/v0/projects/A/issues",
  ]);
  await loadProjects(nerve, app.projectRoot.project, ws, []);
  expect.soft(app.issue.projectIssues.getIssueLoader()).not.toBe("init-loader");
  read.call.answer(json(200, issuePageOf([])));
  await read.promise;
});
