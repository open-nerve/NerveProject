/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// A person's list, whose work items may be of any project: what it asks nerve for, by the conditions the user has set,
// and which of nerve's rows it takes, by the projects they are of.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { runInAction } from "mobx";
import { json, problem } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { accountOf } from "@/store/member/fake-users";
import { loadProjects, projectOf } from "@/store/project/fake-projects";
import { seedAccount } from "@/store/user/fake-account";
import { workspaceOf } from "@/store/workspace/fake-workspaces";
import { issuePageOf, listIssue, requestedIssue } from "../fake-issues";
import { projectPageTab } from "./fake-project-page";

vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: {}, publicClient: {} }));
let app: Awaited<ReturnType<typeof projectPageTab>>["app"];
let nerve: Awaited<ReturnType<typeof projectPageTab>>["nerve"];
const ws = workspaceOf("ws");
const project = projectOf("A", ws.id, { id: "A" });
beforeEach(async () => {
  vi.useFakeTimers();
  ({ app, nerve } = await projectPageTab());
});
afterEach(() => {
  app.dispose();
  vi.useRealTimers();
});

it("memberInitialAndNextPagesKeepRelationAndExplicitProjectScope", async () => {
  const scopedProject = "019a0000-0000-7000-8000-000000000001";
  await loadProjects(nerve, app.projectRoot.project, ws, [projectOf("P", ws.id, { id: scopedProject })]);
  runInAction(() => {
    app.issue.profileIssuesFilter.filters[JSON.stringify(["ws", "actor"])] = {
      richFilters: { project_id__in: "019a0000-0000-7000-8000-000000000001,019a0000-0000-7000-8000-000000000002" },
      displayProperties: undefined,
      kanbanFilters: undefined,
      displayFilters: { order_by: "sort_order", group_by: "project" },
    };
  });
  const store = app.issue.profileIssues;
  const first = await requestedIssue(
    nerve,
    () => store.fetchIssues("ws", { userID: "actor", view: "created" }, { limit: 15 }),
    ["GET", "/api/v0/workspaces/ws/members/actor/issues"]
  );
  expect(first.call.query).toEqual({
    relation: "created",
    project_id: "019a0000-0000-7000-8000-000000000001,019a0000-0000-7000-8000-000000000002",
    order_by: "sort_order",
    sub_issue: "true",
    group_by: "project_id",
    limit: "15",
  });
  first.call.answer(
    json(200, {
      total: 3,
      groups: [
        {
          key: scopedProject,
          total: 3,
          data: [listIssue("a", 10, { project_id: scopedProject })],
          next_cursor: "member:next",
        },
      ],
    })
  );
  await first.promise;
  const next = await requestedIssue(
    nerve,
    () => store.fetchNextIssues("ws", { userID: "actor", view: "created" }, scopedProject),
    ["GET", "/api/v0/workspaces/ws/members/actor/issues"]
  );
  expect(next.call.query).toEqual({ ...first.call.query, cursor: "member:next", group_key: scopedProject });
  next.call.answer(
    json(200, { total: 3, data: [listIssue("b", 20, { project_id: scopedProject })], next_cursor: null })
  );
  await next.promise;
  expect(store.getIssueIds(scopedProject)).toEqual(["a", "b"]);
});

it.each([
  {
    and: [
      { project_id__in: "019a0000-0000-7000-8000-000000000001" },
      { project_id__in: "019a0000-0000-7000-8000-000000000002" },
    ],
  },
  { project_id__exact: "019a0000-0000-7000-8000-000000000001,019a0000-0000-7000-8000-000000000002" },
  { project_id__in: ",019a0000-0000-7000-8000-000000000001" },
])("F01 clears an unrepresentable member project condition %j", async (expression) => {
  runInAction(() => {
    app.issue.profileIssuesFilter.filters[JSON.stringify(["ws", "actor"])] = {
      richFilters: expression,
      displayProperties: undefined,
      kanbanFilters: undefined,
      displayFilters: {},
    };
  });
  const request = await requestedIssue(
    nerve,
    () => app.issue.profileIssues.fetchIssues("ws", { userID: "actor", view: "assigned" }, { limit: 15 }),
    ["GET", "/api/v0/workspaces/ws/members/actor/issues"]
  );
  expect(request.call.query).toEqual({ relation: "assigned", order_by: "-created_at", sub_issue: "true", limit: "15" });
  request.call.answer(json(200, { total: 0, data: [], next_cursor: null }));
  await request.promise;
});

it.each([
  ["broken", {}],
  [{ and: [null, { priority__in: "high" }] }, { priority: "high" }],
  [{ and: "broken", project_id__in: "019a0000-0000-7000-8000-000000000001" }, {}],
  [
    {
      and: [
        [],
        7,
        "broken",
        { and: [{ project_id__in: "019a0000-0000-7000-8000-000000000002" }], priority__in: "low" },
        { priority__in: "high" },
        { project_id__in: "019A0000-0000-7000-8000-000000000001" },
      ],
    },
    { priority: "high", project_id: "019a0000-0000-7000-8000-000000000001" },
  ],
])(
  "fix1 I2/I3 member consumer defaults malformed structure while preserving valid conditions %j",
  async (expression, expected) => {
    runInAction(() => {
      app.issue.profileIssuesFilter.filters[JSON.stringify(["ws", "actor"])] = {
        richFilters: JSON.parse(JSON.stringify(expression)),
        displayProperties: undefined,
        kanbanFilters: undefined,
        displayFilters: {},
      };
    });
    const request = await requestedIssue(
      nerve,
      () => app.issue.profileIssues.fetchIssues("ws", { userID: "actor", view: "assigned" }, { limit: 15 }),
      ["GET", "/api/v0/workspaces/ws/members/actor/issues"]
    );
    expect(request.call.query).toEqual({
      relation: "assigned",
      order_by: "-created_at",
      sub_issue: "true",
      limit: "15",
      ...expected,
    });
    request.call.answer(json(200, { total: 0, data: [], next_cursor: null }));
    await request.promise;
  }
);

it("sends the confirmed member fields after local preference save and reload", async () => {
  const data = new Map<string, string>();
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => data.set(key, value),
    },
  });
  const id = "019a0000-0000-7000-8000-000000000001";
  try {
    await seedAccount(nerve, app.user, { ...accountOf("viewer"), id: "viewer" });
    await app.issue.profileIssuesFilter.updateFilterExpression("ws", "actor", {
      and: [{ state_id__in: id }, { created_by_id__in: id }, { priority__in: "high" }, { project_id__in: id }],
    });
    expect(JSON.parse(data.get("issue_local_filters")!)[0].filters.rich_filters).toEqual({
      and: [{ priority__in: "high" }, { project_id__in: id }],
    });
    await app.issue.profileIssuesFilter.fetchFilters("ws", "actor");
    expect(app.issue.profileIssuesFilter.getIssueFilters("actor", "ws")?.richFilters).toEqual({
      and: [{ priority__in: "high" }, { project_id__in: id }],
    });
    const request = await requestedIssue(
      nerve,
      () => app.issue.profileIssues.fetchIssues("ws", { userID: "actor", view: "assigned" }, { limit: 15 }),
      ["GET", "/api/v0/workspaces/ws/members/actor/issues"]
    );
    expect(request.call.query).toMatchObject({ project_id: id, priority: "high" });
    expect(request.call.query).not.toHaveProperty("state_id");
    expect(request.call.query).not.toHaveProperty("created_by_id");
    request.call.answer(json(200, { total: 0, data: [], next_cursor: null }));
    await request.promise;
  } finally {
    vi.unstubAllGlobals();
  }
});

it.each([403, 404])(
  "a member page returns an unknown project directory refusal (%s) without publishing",
  async (status) => {
    const read = await requestedIssue(
      nerve,
      () => app.issue.profileIssues.fetchIssues("ws", { userID: "actor", view: "assigned" }, { limit: 10 }),
      ["GET", "/api/v0/workspaces/ws/members/actor/issues"]
    );
    read.call.answer(json(200, issuePageOf([listIssue("unknown", 1, { project_id: "not-loaded" })])));
    await until(
      () => nerve.calls.some((call) => call.path === "/api/v0/projects/not-loaded"),
      "project permission directory"
    );
    const refused = expect(read.promise).rejects.toMatchObject({ status });
    nerve.calls.find((call) => call.path === "/api/v0/projects/not-loaded")!.answer(problem(status, "forbidden"));
    await refused;
    expect(app.issue.profileIssues.groups).toBeUndefined();
    expect(app.issue.profileIssues.total).toBeUndefined();
    expect(app.issue.issues.held("unknown")).toBeUndefined();
    expect(app.issue.profileIssues.currentList?.error).toMatchObject({ status });
    expect(app.issue.profileIssues.getIssueLoader()).not.toBe("init-loader");
    expect(nerve.to("/api/v0/projects/not-loaded")).toHaveLength(1);
  }
);

it("a member page with a newly loaded project publishes only after its permission directory answers", async () => {
  const read = await requestedIssue(
    nerve,
    () => app.issue.profileIssues.fetchIssues("ws", { userID: "actor", view: "assigned" }, { limit: 10 }),
    ["GET", "/api/v0/workspaces/ws/members/actor/issues"]
  );
  read.call.answer(json(200, issuePageOf([listIssue("visible", 1, { project_id: "B" })])));
  await until(() => nerve.calls.some((call) => call.path === "/api/v0/projects/B"), "project permission directory");
  expect(app.issue.profileIssues.groups).toBeUndefined();
  nerve.calls.find((call) => call.path === "/api/v0/projects/B")!.answer(json(200, projectOf("B", ws.id, { id: "B" })));
  await read.promise;
  expect(app.issue.profileIssues.getIssueIds()).toEqual(["visible"]);
});

it("a project directory that still reports no membership rejects the whole member page", async () => {
  const read = await requestedIssue(
    nerve,
    () => app.issue.profileIssues.fetchIssues("ws", { userID: "actor", view: "assigned" }, { limit: 10 }),
    ["GET", "/api/v0/workspaces/ws/members/actor/issues"]
  );
  read.call.answer(json(200, issuePageOf([listIssue("unknown", 1, { project_id: "B" })])));
  await until(() => nerve.calls.some((call) => call.path === "/api/v0/projects/B"), "project directory");
  const rejected = expect(read.promise).rejects.toThrow("Required issue project permission");
  nerve.calls
    .find((call) => call.path === "/api/v0/projects/B")!
    .answer(json(200, projectOf("B", ws.id, { id: "B", member_role: null })));
  await rejected;
  expect(app.issue.profileIssues.groups).toBeUndefined();
  expect(app.issue.profileIssues.total).toBeUndefined();
  expect(app.issue.issues.held("unknown")).toBeUndefined();
  expect(app.issue.profileIssues.getIssueLoader()).not.toBe("init-loader");
});

it("a permission loss while awaiting a missing project directory invalidates the whole original member page", async () => {
  const b = projectOf("B", ws.id, { id: "B" });
  const read = await requestedIssue(
    nerve,
    () => app.issue.profileIssues.fetchIssues("ws", { userID: "actor", view: "assigned" }, { limit: 10 }),
    ["GET", "/api/v0/workspaces/ws/members/actor/issues"]
  );
  read.call.answer(json(200, issuePageOf([listIssue("old", 1, { project_id: "B" })])));
  await until(() => nerve.calls.some((call) => call.path === "/api/v0/projects/B"), "project directory");
  await loadProjects(nerve, app.projectRoot.project, ws, [project, b]);
  await loadProjects(nerve, app.projectRoot.project, ws, [project]);
  nerve.calls.find((call) => call.path === "/api/v0/projects/B")!.answer(json(200, b));
  await read.promise;
  expect(app.issue.profileIssues.groups).toBeUndefined();
  expect(app.issue.profileIssues.total).toBeUndefined();
  expect(app.issue.issues.held("old")).toBeUndefined();
  const fresh = await requestedIssue(
    nerve,
    () => app.issue.profileIssues.fetchIssues("ws", { userID: "actor", view: "assigned" }, { limit: 10 }),
    ["GET", "/api/v0/workspaces/ws/members/actor/issues"]
  );
  fresh.call.answer(json(200, issuePageOf([])));
  await fresh.promise;
  expect(app.issue.profileIssues.total).toBe(0);
});

it("a member answer cannot publish an out-of-scope row whose project permission changed in flight", async () => {
  const { IssueListBinding } = await import("./issue-list-binding");
  const b = projectOf("B", ws.id, { id: "B" });
  await loadProjects(nerve, app.projectRoot.project, ws, [project, b]);
  const member = new IssueListBinding(app.issue, {
    scope: "member",
    workspaceSlug: "ws",
    workspaceID: ws.id,
    userID: "actor",
    query: { relation: "assigned", project_id: ["A"], limit: 10 },
  });
  const read = await requestedIssue(nerve, () => member.fetchFirst(), [
    "GET",
    "/api/v0/workspaces/ws/members/actor/issues",
  ]);
  await loadProjects(nerve, app.projectRoot.project, ws, [project]);
  await loadProjects(nerve, app.projectRoot.project, ws, [project, b]);
  const rejected = expect(read.promise).rejects.toThrow("Issue page does not match its scope");
  read.call.answer(json(200, issuePageOf([listIssue("old-b", 1, { project_id: "B" })])));
  await rejected;
  expect(member.value).toBeUndefined();
  expect(app.issue.issues.held("old-b")).toBeUndefined();
});

it("a member page rejects a visible project outside its explicit project scope", async () => {
  const { IssueListBinding } = await import("./issue-list-binding");
  const b = projectOf("B", ws.id, { id: "B" });
  await loadProjects(nerve, app.projectRoot.project, ws, [project, b]);
  const member = new IssueListBinding(app.issue, {
    scope: "member",
    workspaceSlug: "ws",
    workspaceID: ws.id,
    userID: "actor",
    query: { relation: "assigned", project_id: ["A"], limit: 10 },
  });
  const read = await requestedIssue(nerve, () => member.fetchFirst(), [
    "GET",
    "/api/v0/workspaces/ws/members/actor/issues",
  ]);
  const rejected = expect(read.promise).rejects.toThrow("Issue page does not match its scope");
  read.call.answer(json(200, issuePageOf([listIssue("b", 1, { project_id: "B" })])));
  await rejected;
  expect(member.value).toBeUndefined();
  expect(app.issue.issues.held("b")).toBeUndefined();
});
