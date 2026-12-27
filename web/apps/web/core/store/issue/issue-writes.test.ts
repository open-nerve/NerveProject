/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { IssueDetail } from "@nerve/api-client";
import { issueDetailOf, issueOf, issueStoreTab, requestedIssue } from "./fake-issues";
import { json } from "@/lib/auth/fake-nerve";
import { track, until } from "@/lib/auth/fake-time";
import { IssueListBinding } from "./helpers/issue-list-binding";
import type { IssueChange } from "@nerve/types";
import { loadProjects, projectOf } from "@/store/project/fake-projects";
vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: {}, publicClient: {} }));
vi.mock("@/hooks/store/store-context", () => ({ rootStore: undefined }));
let tab: Awaited<ReturnType<typeof issueStoreTab>>;
const version = (n: number) => `2026-10-28T00:00:00.00000000${n}Z`;
beforeEach(async () => {
  vi.useFakeTimers();
  tab = await issueStoreTab();
});
afterEach(() => {
  tab.app.dispose();
  vi.useRealTimers();
});

// The write unit takes the scope its caller gives (P7a spec 2.1): it never works one out from the held copy.
it("confirms a write into the lists covering the scope it is given, whatever project the held copy names", async () => {
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [
    tab.project,
    projectOf("B", tab.workspace.id, { id: "B" }),
  ]);
  const given = new IssueListBinding(tab.app.issue, {
    scope: "project",
    workspaceSlug: "ws",
    workspaceID: tab.workspace.id,
    projectID: "B",
    query: { group_by: "state_id", order_by: "sort_order", limit: 10 },
  });
  const listed = { ...issueOf("x", "B"), state_id: "A", sort_order: 5, updated_at: version(1) };
  const read = await requestedIssue(tab.nerve, () => given.fetchFirst(), ["GET", "/api/v0/projects/B/issues"]);
  read.call.answer(
    json(200, {
      total: 1,
      groups: [
        { key: "A", total: 1, data: [listed], next_cursor: null },
        { key: "B", total: 0, data: [], next_cursor: null },
      ],
    })
  );
  await read.promise;
  tab.app.issue.acceptListIssues([{ ...listed, project_id: "A", updated_at: version(2) }], tab.app.issue.captureRead());
  expect(tab.app.issue.issues.getIssueById("x")?.project_id).toBe("A");
  const writing = await requestedIssue(
    tab.nerve,
    () => tab.app.issue.writes.updateIssue("x", () => ({ state_id: "B" }), undefined, tab.app.issue.scope("ws", "B")),
    ["PATCH", "/api/v0/issues/x"]
  );
  writing.call.answer(json(200, { ...issueDetailOf("x", "B"), state_id: "B", sort_order: 5, updated_at: version(3) }));
  await writing.promise;
  await vi.advanceTimersByTimeAsync(1);
  expect(given.group("A")?.rows.map((row) => row.id)).toEqual([]);
  expect(given.group("B")?.rows.map((row) => row.id)).toEqual(["x"]);
});

// A change's fields, the cycle too, go as given, each in its turn (P7a spec 2.2, R3; its sets: issue-write-sets.test).
const senders: [string, (change: IssueChange) => Promise<unknown>][] = [
  ["a list's update", (change) => tab.app.issue.projectIssues.updateIssue("ws", "A", "x", change)],
  ["the detail's update", (change) => tab.app.issue.issueDetail.updateIssue("ws", "A", "x", change)],
];
const answerOf = (fields: Partial<IssueDetail>, n: number): IssueDetail => ({
  ...issueDetailOf("x"),
  ...fields,
  updated_at: version(n),
});
const PATCH = ["PATCH", "/api/v0/issues/x"] as const;

it.each(senders)(
  "%s sends each cycle as given, null to leave, whatever cycle the work item then holds",
  async (_, send) => {
    const { nerve, app } = tab;
    app.issue.issues.acceptRead(answerOf({ cycle_id: "C0" }, 1), app.issue.captureRead());
    nerve.calls.length = 0;
    const first = await requestedIssue(nerve, () => send({ cycle_id: "C1" }), [...PATCH]);
    expect(first.call.body).toEqual({ cycle_id: "C1" });
    const second = track(send({ cycle_id: null }));
    first.call.answer(json(200, answerOf({ cycle_id: "C1" }, 2)));
    await first.promise;
    await until(() => nerve.calls.length === 2, "the second change");
    expect(nerve.calls[1]?.body).toEqual({ cycle_id: null });
    nerve.calls[1]?.answer(json(200, answerOf({ cycle_id: null }, 3)));
    await until(() => second.settled, "the second change");
    const again = await requestedIssue(nerve, () => send({ cycle_id: null }), [...PATCH]);
    expect(again.call.body, "the cycle held is no reason to leave it out").toEqual({ cycle_id: null });
    again.call.answer(json(200, answerOf({ cycle_id: null }, 4)));
    await again.promise;
    expect(app.issue.issues.getIssueById("x")).toMatchObject({ cycle_id: null });
  }
);
