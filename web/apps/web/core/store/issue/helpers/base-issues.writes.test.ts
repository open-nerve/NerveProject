/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// The changes nerve confirms, in the lists that show them: their rows and their counts, whatever was read meanwhile.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Issue } from "@nerve/api-client";
import { answered, json } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { labelOf, projectOf, stateOf } from "@/store/project/fake-projects";
import { workspaceOf } from "@/store/workspace/fake-workspaces";
import { issueDetailOf, issuePageOf, listIssue, requestedIssue, wholeView } from "../fake-issues";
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
const accept = (issues: Issue[]) => app.issue.acceptListIssues(issues, app.issue.captureRead());
const load = () => loadProjectPage({ app, nerve });

it("W1 wholeArrivingWhileCreateIsOutKeepsServerCountsForOffscreenIssue", async () => {
  await load();
  const creating = await requestedIssue(
    nerve,
    () => app.issue.projectIssues.createIssue(ws.slug, "A", { name: "new" }),
    ["POST", "/api/v0/projects/A/issues"]
  );
  await load();
  creating.call.answer(json(201, { ...issueDetailOf("x"), sort_order: 20, state_id: "B" }));
  await creating.promise;
  expect(app.issue.projectIssues.getGroupIssueCount("B")).toBe(5);
  expect(app.issue.projectIssues.groups?.get("B")?.stale).toBe(true);
  expect(app.issue.projectIssues.total).toBe(10);
});

it("coreWritesUseSingleCoordinatorBeforeCanonicalMigration", async () => {
  await load();
  const before = app.issue.issues.getIssueById("a");
  const first = await requestedIssue(
    nerve,
    () => app.issue.projectIssues.updateIssue(ws.slug, "A", "a", { state_id: "B" }),
    ["PATCH", "/api/v0/issues/a"]
  );
  const second = app.issue.projectIssues.updateIssue(ws.slug, "A", "a", { name: "renamed" });
  expect(nerve.calls).toHaveLength(2);
  expect(app.issue.issues.getIssueById("a")).toEqual(before);
  expect(app.issue.projectIssues.getGroupIssueCount("A")).toBe(5);
  const rejection = expect(first.promise).rejects.toBeDefined();
  first.call.answer(json(403, { code: "forbidden", message: "refused" }));
  await rejection;
  await until(() => nerve.calls.length === 3, "queued successor");
  expect(app.issue.issues.getIssueById("a")).toEqual(before);
  nerve.calls[2]!.answer(json(200, { ...issueDetailOf("a"), state_id: "A", name: "renamed", sort_order: 10 }));
  await second;
  expect(app.issue.issues.getIssueById("a")?.name).toBe("renamed");
  expect(app.issue.projectIssues.getIssueIds("A")).toEqual(["a"]);
  expect(app.issue.projectIssues.getGroupIssueCount("A")).toBe(5);
  expect(app.issue.archivedIssues.groups).toBeUndefined();
});

it("archiveAndRestoreConfirmEveryFetchedCopyOnceAndLeaveUnrelatedScopeAlone", async () => {
  const source = { ...issueDetailOf("x"), assignee_ids: ["actor"] };
  await answered(
    nerve,
    () => app.issue.projectIssues.fetchIssues("ws", "A", { limit: 20, query: { group_by: undefined } }),
    ["GET", "/api/v0/projects/A/issues"],
    issuePageOf([source]),
    "project list"
  );
  await answered(
    nerve,
    () => app.issue.archivedIssues.fetchIssues("ws", "A", { limit: 20 }),
    ["GET", "/api/v0/projects/A/issues"],
    issuePageOf([]),
    "archive list"
  );
  await answered(
    nerve,
    () => app.issue.profileIssues.fetchIssues("ws", "actor", { limit: 20 }, "assigned"),
    ["GET", "/api/v0/workspaces/ws/members/actor/issues"],
    issuePageOf([source]),
    "profile list"
  );
  const pending = await requestedIssue(nerve, () => app.issue.projectIssues.archiveIssue("ws", "A", "x"), [
    "POST",
    "/api/v0/issues/x/archive",
  ]);
  expect([app.issue.projectIssues.total, app.issue.archivedIssues.total, app.issue.profileIssues.total]).toEqual([
    1, 0, 1,
  ]);
  pending.call.answer(
    json(200, { ...source, archived_at: "2026-10-29T00:00:00Z", updated_at: "2026-10-29T00:00:00Z" })
  );
  await pending.promise;
  expect([app.issue.projectIssues.total, app.issue.archivedIssues.total, app.issue.profileIssues.total]).toEqual([
    0, 1, 0,
  ]);
  await answered(
    nerve,
    () => app.issue.archivedIssues.restoreIssue("ws", "A", "x"),
    ["POST", "/api/v0/issues/x/unarchive"],
    { ...source, updated_at: "2026-10-29T00:00:01Z" },
    "restore"
  );
  expect([app.issue.projectIssues.total, app.issue.archivedIssues.total, app.issue.profileIssues.total]).toEqual([
    1, 0, 1,
  ]);
});

it("writeFreezesBodyBeforeAndHeldSourcesAfterRequiredDirectoryWait", async () => {
  const stateA = stateOf(project, "Alpha", "unstarted", 1),
    stateB = stateOf(project, "Beta", "started", 2);
  await answered(
    nerve,
    () => app.state.fetchProjectStates("A"),
    ["GET", "/api/v0/projects/A/states"],
    { data: [stateA] },
    "states"
  );
  const options = { limit: 10, query: { group_by: "state_id" as const, order_by: "state_name" as const } };
  await answered(
    nerve,
    () => app.issue.projectIssues.fetchIssues("ws", "A", options),
    ["GET", "/api/v0/projects/A/issues"],
    {
      total: 3,
      groups: [
        { key: stateA.id, total: 2, data: [listIssue("a", 1, { state_id: stateA.id })], next_cursor: "A-next" },
        { key: stateB.id, total: 1, data: [], next_cursor: "B-next" },
      ],
    },
    "name list"
  );
  // A detail has the off-window issue in a state the list's old directory did not contain.
  accept([listIssue("x", 5, { state_id: stateB.id, name: "old" })]);
  const wait = await requestedIssue(
    nerve,
    () =>
      app.issue.writes.updateIssue(
        "x",
        (held) => ({ name: `${held.name}!`, state_id: stateA.id }),
        undefined,
        app.issue.scope("ws", "A")
      ),
    ["GET", "/api/v0/projects/A/states"]
  );
  accept([listIssue("x", 5, { state_id: stateA.id, name: "latest", updated_at: "2026-10-28T01:00:00Z" })]);
  expect(nerve.calls.some((call) => call.method === "PATCH")).toBe(false);
  wait.call.answer(json(200, { data: [stateA, stateB] }));
  await until(() => nerve.calls.some((call) => call.method === "PATCH"), "write after directory");
  const patch = nerve.calls.at(-1)!;
  expect(patch.body).toEqual({ name: "latest!", state_id: stateA.id });
  patch.answer(
    json(200, { ...issueDetailOf("x"), state_id: stateA.id, name: "latest!", updated_at: "2026-10-29T00:00:00Z" })
  );
  await wait.promise;
  expect([
    app.issue.projectIssues.getGroupIssueCount(stateA.id),
    app.issue.projectIssues.getGroupIssueCount(stateB.id),
  ]).toEqual([2, 1]);
  expect([...app.issue.projectIssues.groups!.values()].every((group) => group.stale)).toBe(true);
});

it("ownReadBeforeWriteAnswerKeepsOffWindowBeforeMembershipWithoutWholeRefetch", async () => {
  await load();
  const before = listIssue("x", 20, { state_id: "A" });
  accept([before]);
  const patch = await requestedIssue(
    nerve,
    () => app.issue.projectIssues.updateIssue("ws", "A", "x", { state_id: "B" }),
    ["PATCH", "/api/v0/issues/x"]
  );
  const after = { ...issueDetailOf("x"), state_id: "B", sort_order: 20, updated_at: "2026-10-29T00:00:00Z" };
  await answered(
    nerve,
    () => app.issue.projectIssues.fetchNextIssues("ws", "A", "B"),
    ["GET", "/api/v0/projects/A/issues"],
    { total: 6, data: [after], next_cursor: "more" },
    "own read"
  );
  patch.call.answer(json(200, after));
  await patch.promise;
  expect([
    app.issue.projectIssues.total,
    app.issue.projectIssues.getGroupIssueCount("A"),
    app.issue.projectIssues.getGroupIssueCount("B"),
  ]).toEqual([10, 4, 6]);
  expect([...app.issue.projectIssues.groups!.values()].every((group) => !group.stale)).toBe(true);
  expect(nerve.calls).toHaveLength(3);
});

it.each([200, 403])("listCreatedDuringWrite prepares directories; %s preserves the confirmed write", async (status) => {
  await answered(
    nerve,
    () => app.label.fetchProjectLabels("A"),
    ["GET", "/api/v0/projects/A/labels"],
    { data: [] },
    "initial directory"
  );
  accept([listIssue("x", 20, { label_ids: ["before-label"] })]);
  const patch = await requestedIssue(
    nerve,
    () =>
      app.issue.projectIssues.updateIssue("ws", "A", "x", {
        labels: { add: ["after-label"], remove: ["before-label"] },
      }),
    ["PATCH", "/api/v0/issues/x"]
  );
  await answered(
    nerve,
    () =>
      app.issue.projectIssues.fetchIssues("ws", "A", {
        limit: 10,
        query: { group_by: undefined, order_by: "label_name" },
      }),
    ["GET", "/api/v0/projects/A/issues"],
    { total: 5, data: [listIssue("a", 1)], next_cursor: "next" },
    "new list"
  );
  const baseline = nerve.calls.length;
  patch.call.answer(
    json(200, { ...issueDetailOf("x"), label_ids: ["after-label"], updated_at: "2026-10-29T00:00:00Z" })
  );
  await vi.advanceTimersByTimeAsync(10);
  expect(patch.result.settled).toBe(false);
  expect(nerve.calls[baseline]).toMatchObject({ path: "/api/v0/projects/A/labels" });
  nerve.calls[baseline]!.answer(
    json(
      status,
      status === 403
        ? { code: "forbidden" }
        : {
            data: [
              labelOf(project, "Before", 1, { id: "before-label" }),
              labelOf(project, "After", 2, { id: "after-label" }),
            ],
          }
    )
  );
  await patch.promise;
  if (status === 200) {
    await until(
      () => nerve.calls.some((call) => call.path === "/api/v0/issues/x" && call.method === "GET"),
      "direct confirmation verification"
    );
    nerve.calls
      .at(-1)!
      .answer(json(200, { ...issueDetailOf("x"), label_ids: ["after-label"], updated_at: "2026-10-29T00:00:00Z" }));
    await vi.advanceTimersByTimeAsync(1);
    const refresh = nerve.calls.at(-1)!;
    if (refresh.path === "/api/v0/projects/A/issues") refresh.answer(json(200, issuePageOf([])));
    await vi.advanceTimersByTimeAsync(1);
  }
  expect(app.issue.issues.getIssueById("x")?.label_ids).toEqual(["after-label"]);
  expect(nerve.calls.filter((call) => call.method === "PATCH")).toHaveLength(1);
  if (status === 403) {
    const list = app.issue.projectIssues.currentList!;
    expect(list.error).toMatchObject({ status: 403 });
    expect([list.value?.stale, wholeView(list).due()], "to be read again, but by a retry alone").toEqual([true, []]);
    // it holds a page only, and any of its rows may have moved: a retry reads the whole
    const retry = await requestedIssue(nerve, () => wholeView(list).retryFailed(), [
      "GET",
      "/api/v0/projects/A/issues",
    ]);
    expect(retry.call.query).toMatchObject({ order_by: "label_name", limit: "10" });
    expect(retry.call.query).not.toHaveProperty("cursor");
    retry.call.answer(json(200, issuePageOf([])));
    await retry.promise;
    expect([list.error, wholeView(list).due()]).toEqual([undefined, []]);
  }
});
