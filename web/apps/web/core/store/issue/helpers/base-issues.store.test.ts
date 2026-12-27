/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// The pages of a project's list: what each asks nerve for, and what its answer makes of the rows and the counts shown.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Issue } from "@nerve/api-client";
import { answered, json } from "@/lib/auth/fake-nerve";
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

it("nextPageKeepsExactQueryAndCursor", async () => {
  await load();
  const { promise, call } = await requestedIssue(
    nerve,
    () => app.issue.projectIssues.fetchNextIssues(ws.slug, "A", "B"),
    ["GET", "/api/v0/projects/A/issues"]
  );
  expect(call.query).toEqual({
    order_by: "sort_order",
    sub_issue: "true",
    group_by: "state_id",
    limit: "10",
    cursor: "B:c/?",
    group_key: "B",
  });
  call.answer(json(200, { total: 5, data: [listIssue("c", 20, { state_id: "B" })], next_cursor: null }));
  await promise;
  expect(app.issue.projectIssues.getIssueIds("B")).toEqual(["b", "c"]);
});

it("staleReloadReplacesOnlyTargetFirstPage", async () => {
  await load();
  const list = app.issue.projectIssues.currentList!;
  accept([listIssue("b", 11, { state_id: "B", updated_at: "2026-10-29T00:00:00Z" })]);
  const refresh = await requestedIssue(nerve, () => wholeView(list).refreshStale(), [
    "GET",
    "/api/v0/projects/A/issues",
  ]);
  expect(refresh.call.query.group_key).toBe("B");
  expect("cursor" in refresh.call.query).toBe(false);
  refresh.call.answer(json(200, { total: 2, data: [listIssue("new", 4, { state_id: "B" })], next_cursor: null }));
  await refresh.promise;
  expect(app.issue.projectIssues.getIssueIds("A")).toEqual(["a"]);
  expect(app.issue.projectIssues.getIssueIds("B")).toEqual(["new"]);
  expect(app.issue.projectIssues.total).toBe(7);
});

it("pageTotalReplacesEarlierAdjustedTotal", async () => {
  await load();
  await answered(
    nerve,
    () => app.issue.projectIssues.createIssue(ws.slug, "A", { name: "x" }),
    ["POST", "/api/v0/projects/A/issues"],
    { ...issueDetailOf("x"), state_id: "B", sort_order: 20 },
    "create"
  );
  expect(app.issue.projectIssues.getGroupIssueCount("B")).toBe(6);
  await answered(
    nerve,
    () => app.issue.projectIssues.fetchNextIssues(ws.slug, "A", "B"),
    ["GET", "/api/v0/projects/A/issues"],
    { total: 7, data: [listIssue("x", 20, { state_id: "B" })], next_cursor: null },
    "next"
  );
  expect(app.issue.projectIssues.getGroupIssueCount("B")).toBe(7);
  expect(app.issue.projectIssues.getIssueIds("B")).toEqual(["b", "x"]);
});

it("malformedLastRowCannotPublishEarlierEntitiesFromTheSamePage", async () => {
  await load();
  const before = app.issue.issues.getIssueById("a");
  const request = await requestedIssue(nerve, () => app.issue.projectIssues.fetchIssues(ws.slug, "A", { limit: 10 }), [
    "GET",
    "/api/v0/projects/A/issues",
  ]);
  const refused = expect(request.promise).rejects.toThrow("Unsafe page count");
  request.call.answer(
    json(
      200,
      issuePageOf([
        listIssue("a", 1, { name: "should not publish" }),
        listIssue("bad", 2, { link_count: Number.MAX_SAFE_INTEGER + 1 }),
      ])
    )
  );
  await refused;
  expect(app.issue.issues.getIssueById("a")).toEqual(before);
  expect(app.issue.issues.getIssueById("bad")).toBeUndefined();
  expect(app.issue.projectIssues.getIssueIds("A")).toEqual(["a"]);
});

it("selectedCellContinuationKeepsBothGroupKeysAndAllQueryFields", async () => {
  const request = await requestedIssue(
    nerve,
    () =>
      app.issue.projectIssues.fetchIssues("ws", "A", {
        limit: 4,
        query: { sub_group_by: "priority", priority: ["high"] },
      }),
    ["GET", "/api/v0/projects/A/issues"]
  );
  request.call.answer(
    json(200, {
      total: 5,
      groups: [
        {
          key: "A",
          total: 5,
          subgroups: [
            {
              key: "high",
              total: 5,
              data: [listIssue("a", 10, { state_id: "A", priority: "high" })],
              next_cursor: "cell:opaque",
            },
          ],
        },
      ],
      subgroup_totals: [{ key: "high", total: 5 }],
    })
  );
  await request.promise;
  const next = await requestedIssue(nerve, () => app.issue.projectIssues.fetchNextIssues("ws", "A", "A", "high"), [
    "GET",
    "/api/v0/projects/A/issues",
  ]);
  expect(next.call.query).toEqual({
    order_by: "sort_order",
    sub_issue: "true",
    group_by: "state_id",
    sub_group_by: "priority",
    priority: "high",
    limit: "4",
    group_key: "A",
    sub_group_key: "high",
    cursor: "cell:opaque",
  });
  next.call.answer(json(200, { total: 5, data: [], next_cursor: null }));
  await next.promise;
});

it("pageMergesDeduplicateDroppedRowAndKeepsServerCursorBoundary", async () => {
  await load();
  const change = await requestedIssue(
    nerve,
    () =>
      app.issue.writes.updateIssue(
        "a",
        () => ({ state_id: "B", sort_order: 20 }),
        { group: "B", binding: app.issue.projectIssues.currentList },
        app.issue.scope("ws", "A")
      ),
    ["PATCH", "/api/v0/issues/a"]
  );
  const after = { ...issueDetailOf("a"), state_id: "B", sort_order: 20, updated_at: "2026-10-29T00:00:00Z" };
  change.call.answer(json(200, after));
  await change.promise;
  expect(app.issue.projectIssues.groups?.get("B")?.boundary?.key).toBe(20);
  expect(app.issue.projectIssues.groups?.get("B")?.cursorBoundary?.key).toBe(10);
  const next = await requestedIssue(nerve, () => app.issue.projectIssues.fetchNextIssues("ws", "A", "B"), [
    "GET",
    "/api/v0/projects/A/issues",
  ]);
  expect(next.call.query.cursor).toBe("B:c/?");
  next.call.answer(json(200, { total: 6, data: [after, listIssue("tail", 30, { state_id: "B" })], next_cursor: null }));
  await next.promise;
  expect(app.issue.projectIssues.getIssueIds("B")).toEqual(["b", "a", "tail"]);
  expect(app.issue.projectIssues.getGroupIssueCount("B")).toBe(6);
});
