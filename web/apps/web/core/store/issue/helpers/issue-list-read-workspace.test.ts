/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// A workspace's list is a scope of its own (M7/P6b spec 2.3, R1): every role of the workspace reads it, its guests too
// (the rule of workspace_issue.list), where a member's list and a project's archive take an admin or a member; it reads
// nerve's workspace list, flat, a later page by its cursor alone; it takes a page only of its workspace and, when it
// names projects, of them; a write in a project it covers comes into it; and it does not hang on the caller's
// membership of the workspace, as a member's list does. The stores and HTTP are real.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { json, problem } from "@/lib/auth/fake-nerve";
import type { Role } from "@/lib/permissions";
import type { WorkspaceIssueQuery } from "@/lib/issue-list/queries";
import { loadProjects, projectOf } from "@/store/project/fake-projects";
import { loadWorkspaces, workspaceOf } from "@/store/workspace/fake-workspaces";
import { issueOf, issuePageOf, requestedIssue } from "../fake-issues";
import { issueStoreTab } from "../fake-issue-tab";
import { IssueListBinding } from "./issue-list-binding";
import { allowsRole, type IssueListScope } from "./issue-list-read";

let tab: Awaited<ReturnType<typeof issueStoreTab>>;
beforeEach(async () => {
  vi.useFakeTimers();
  tab = await issueStoreTab();
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [
    tab.project,
    projectOf("B", tab.workspace.id, { id: "B" }),
  ]);
});
afterEach(() => {
  tab.app.dispose();
});

const at = { workspaceSlug: "ws", workspaceID: "id-ws" };
const workspaceList = (query: WorkspaceIssueQuery = {}) =>
  new IssueListBinding(tab.app.issue, { ...at, scope: "workspace", query: { order_by: "-created_at", ...query } });
const LIST: [string, string] = ["GET", "/api/v0/workspaces/ws/issues"];
/** A work item of project, created at the hour given: the newest first is the lists' order here. */
const createdAt = (id: string, hour: number, project = "A") => ({
  ...issueOf(id, project),
  created_at: `2026-10-28T0${hour}:00:00Z`,
});

it.each<[Role | undefined, boolean[]]>([
  [undefined, [false, false, false, false]],
  [5, [true, false, false, true]],
  [15, [true, true, true, true]],
  [20, [true, true, true, true]],
])("with the role %s reads a project's open list, its archive, a member's list, a workspace's: %j", (role, read) => {
  const scopes: IssueListScope[] = [
    { ...at, scope: "project", projectID: "A", query: {} },
    { ...at, scope: "project", projectID: "A", query: { archived: true } },
    { ...at, scope: "member", userID: "actor", query: { relation: "assigned" } },
    { ...at, scope: "workspace", query: {} },
  ];
  expect(scopes.map((scope) => allowsRole(scope, role))).toEqual(read);
});

it("reads nerve's workspace list with its query, flat, and a later page by its cursor alone", async () => {
  const list = workspaceList({ assignee_id: ["me"], project_id: ["A", "B"], sub_issue: true, limit: 2 });
  const first = await requestedIssue(tab.nerve, () => list.fetchFirst(), LIST);
  expect(first.call.query).toEqual({
    assignee_id: "me",
    project_id: "A,B",
    order_by: "-created_at",
    sub_issue: "true",
    limit: "2",
  });
  first.call.answer(json(200, { ...issuePageOf([createdAt("x", 3), createdAt("y", 2, "B")], "c1"), total: 3 }));
  await first.promise;
  expect(list.value?.total).toBe(3);
  expect(list.group("")?.rows.map((row) => row.id)).toEqual(["x", "y"]);
  expect(tab.app.issue.issues.held("y")?.project_id).toBe("B");
  const next = await requestedIssue(tab.nerve, () => list.fetchNext(""), LIST);
  expect(next.call.query).toEqual({ ...first.call.query, cursor: "c1" });
  next.call.answer(json(200, { ...issuePageOf([createdAt("z", 1)]), total: 3 }));
  await next.promise;
  expect(list.group("")?.rows.map((row) => row.id)).toEqual(["x", "y", "z"]);
});

it.each([
  ["a project its query leaves out", issueOf("y", "B")],
  ["another workspace", issueOf("y", "A", "other-ws")],
])("takes no row of %s", async (_where, row) => {
  const list = workspaceList({ project_id: ["A"] });
  const read = await requestedIssue(tab.nerve, () => list.fetchFirst(), LIST);
  read.call.answer(json(200, issuePageOf([issueOf("x"), row])));
  await expect(read.promise).rejects.toThrow("Issue page does not match its scope");
  expect(list.value).toBeUndefined();
  expect(tab.app.issue.issues.held("y")).toBeUndefined();
});

it("is read by the workspace's guest, as by its admins and members", async () => {
  await loadWorkspaces(tab.nerve, tab.app.workspaceRoot, [workspaceOf("ws", { role: 5 })]);
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [
    projectOf("A", tab.workspace.id, { id: "A", member_role: 5 }),
  ]);
  const list = workspaceList();
  const read = await requestedIssue(tab.nerve, () => list.fetchFirst(), LIST);
  read.call.answer(json(200, issuePageOf([issueOf("x")])));
  await read.promise;
  expect(list.group("")?.rows.map((row) => row.id)).toEqual(["x"]);
});

describe("of projects the tab does not know yet, answered before the workspace's projects are", () => {
  const news = ["C", "D"].map((id) => projectOf(id, "id-ws", { id }));
  const known = ["A", "B"].map((id) => projectOf(id, "id-ws", { id }));
  const DIRECTORY = "/api/v0/workspaces/ws/projects";
  /** The projects asked for one at a time. */
  const asked = () =>
    tab.nerve.calls.map((call) => call.path).filter((path) => /^\/api\/v0\/projects\/\w+$/.test(path));
  /** The list read while the workspace's projects are, and answered first. */
  const readBeforeProjects = async () => {
    const projects = await requestedIssue(
      tab.nerve,
      () => tab.app.projectRoot.project.fetchProjects(tab.workspace).catch(() => undefined),
      ["GET", DIRECTORY]
    );
    const list = workspaceList();
    const read = await requestedIssue(tab.nerve, () => list.fetchFirst(), LIST);
    read.call.answer(json(200, issuePageOf([createdAt("x", 3, "C"), createdAt("y", 2, "D"), createdAt("z", 1, "C")])));
    await vi.advanceTimersByTimeAsync(100);
    expect([list.value, asked()]).toEqual([undefined, []]);
    return { list, read, projects: projects.call };
  };

  it("waits for them, and asks for none alone", async () => {
    const { list, read, projects } = await readBeforeProjects();
    projects.answer(json(200, { data: [...known, ...news] }));
    await read.promise;
    expect(list.group("")?.rows.map((row) => row.id)).toEqual(["x", "y", "z"]);
    expect(asked()).toEqual([]);
  });

  it.each([
    { what: "nerve could not give them", answer: problem(503, "server_busy") },
    { what: "they are not among them", answer: json(200, { data: known }) },
  ])("asks for each alone once $what", async ({ answer }) => {
    const { list, read, projects } = await readBeforeProjects();
    tab.nerve.respond = (call) => {
      const one = news.find(({ id }) => call.path === `/api/v0/projects/${id}`);
      if (one) call.answer(json(200, one));
    };
    projects.answer(answer);
    await read.promise;
    expect(list.group("")?.rows.map((row) => row.id)).toEqual(["x", "y", "z"]);
    expect(asked()).toEqual(["/api/v0/projects/C", "/api/v0/projects/D"]);
  });
});

/** A write in a project of a workspace, as the write's queue gives it to the lists. */
const write = (projectID: string, workspaceID = "id-ws") => ({ workspaceSlug: "ws", workspaceID, projectID });

it("covers a write in its workspace's projects, or in those its query names", () => {
  const whole = workspaceList();
  const named = workspaceList({ project_id: ["A"] });
  expect([whole.covers(write("A")), whole.covers(write("B")), whole.covers(write("A", "other-ws"))]).toEqual([
    true,
    true,
    false,
  ]);
  expect([named.covers(write("A")), named.covers(write("B"))]).toEqual([true, false]);
});

it("keeps its rows when the caller's membership of the workspace changes, where a member's list is read again", async () => {
  const workspace = workspaceList();
  const member = new IssueListBinding(tab.app.issue, {
    ...at,
    scope: "member",
    userID: "actor",
    query: { relation: "created", order_by: "-created_at" },
  });
  tab.nerve.calls.length = 0;
  tab.nerve.respond = (call) => call.answer(json(200, issuePageOf([issueOf("x")])));
  await Promise.all([workspace.fetchFirst(), member.fetchFirst()]);
  tab.nerve.respond = undefined;
  expect(tab.nerve.calls.map((call) => call.path)).toEqual([LIST[1], "/api/v0/workspaces/ws/members/actor/issues"]);
  await loadWorkspaces(tab.nerve, tab.app.workspaceRoot, [workspaceOf("ws", { role: 5 })]);
  expect(workspace.value?.total).toBe(1);
  expect(member.value).toBeUndefined();
});
