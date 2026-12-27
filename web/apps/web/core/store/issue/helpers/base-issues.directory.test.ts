/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// A list in the order of names, of the states, the labels or the members of its work items: it needs the names of all of
// them before it shows a row.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { answered, json, problem } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { membershipOf } from "@/store/member/workspace/fake-members";
import { labelOf, projectOf, stateOf } from "@/store/project/fake-projects";
import { workspaceOf } from "@/store/workspace/fake-workspaces";
import { issuePageOf, listIssue, requestedIssue } from "../fake-issues";
import { projectPageTab } from "./fake-project-page";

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

it("nameOrderedListWaitsForItsRequiredDirectoryBeforePublishingAnyRows", async () => {
  const state = stateOf(project, "Waiting", "unstarted", 1000);
  const request = await requestedIssue(
    nerve,
    () =>
      app.issue.projectIssues.fetchIssues(ws.slug, "A", {
        limit: 10,
        query: { group_by: undefined, order_by: "state_name" },
      }),
    ["GET", "/api/v0/projects/A/issues"]
  );
  request.call.answer(json(200, issuePageOf([listIssue("x", 1, { state_id: state.id })])));
  await vi.advanceTimersByTimeAsync(10);
  expect(request.result.settled).toBe(false);
  expect(app.issue.issues.getIssueById("x")).toBeUndefined();
  expect(nerve.calls[1]).toMatchObject({ method: "GET", path: "/api/v0/projects/A/states" });
  nerve.calls[1]!.answer(json(200, { data: [state] }));
  await request.promise;
  expect(app.issue.projectIssues.groups?.get("")?.rows[0]?.key).toBe("waiting");
});

it("requiredDirectoryRefusalRejectsWithoutPublishingRowsOrNullNameKeys", async () => {
  const request = await requestedIssue(
    nerve,
    () =>
      app.issue.projectIssues.fetchIssues(ws.slug, "A", {
        limit: 10,
        query: { group_by: undefined, order_by: "label_name" },
      }),
    ["GET", "/api/v0/projects/A/issues"]
  );
  request.call.answer(json(200, issuePageOf([listIssue("x", 1, { label_ids: ["label"] })])));
  await vi.advanceTimersByTimeAsync(10);
  expect(request.result.settled).toBe(false);
  expect(nerve.calls[1]).toMatchObject({ method: "GET", path: "/api/v0/projects/A/labels" });
  const refused = expect(request.promise).rejects.toBeDefined();
  nerve.calls[1]!.answer(json(403, { code: "forbidden" }));
  await refused;
  expect(app.issue.projectIssues.groups).toBeUndefined();
  expect(app.issue.issues.getIssueById("x")).toBeUndefined();
});

it("existingLabelDirectoryMissingOneReferenceIsRefetchedOnceBeforeTakingTheMinimum", async () => {
  const zebra = labelOf(project, "Zebra", 1),
    alpha = labelOf(project, "Alpha", 2);
  await answered(
    nerve,
    () => app.label.fetchProjectLabels("A"),
    ["GET", "/api/v0/projects/A/labels"],
    { data: [zebra] },
    "initial labels"
  );
  const request = await requestedIssue(
    nerve,
    () =>
      app.issue.projectIssues.fetchIssues("ws", "A", {
        limit: 10,
        query: { group_by: undefined, order_by: "label_name" },
      }),
    ["GET", "/api/v0/projects/A/issues"]
  );
  request.call.answer(json(200, issuePageOf([listIssue("x", 1, { label_ids: [zebra.id, alpha.id] })])));
  await until(() => nerve.calls.length === 3, "missing label refetch");
  expect(app.issue.issues.getIssueById("x")).toBeUndefined();
  nerve.calls[2]!.answer(json(200, { data: [zebra, alpha] }));
  await request.promise;
  expect(app.issue.projectIssues.groups?.get("")?.rows[0]?.key).toBe("alpha");
  expect(nerve.calls.filter((call) => call.path.endsWith("/labels"))).toHaveLength(2);
});

it("authoritativeDirectoryStillMissingAReferenceRejectsWithoutRetryLoop", async () => {
  const request = await requestedIssue(
    nerve,
    () =>
      app.issue.projectIssues.fetchIssues("ws", "A", {
        limit: 10,
        query: { group_by: undefined, order_by: "state_name" },
      }),
    ["GET", "/api/v0/projects/A/issues"]
  );
  request.call.answer(json(200, issuePageOf([listIssue("x", 1, { state_id: "missing" })])));
  await until(() => nerve.calls.length === 2, "states directory");
  const refused = expect(request.promise).rejects.toThrow("Required issue directory");
  nerve.calls[1]!.answer(json(200, { data: [] }));
  await refused;
  expect(nerve.calls).toHaveLength(2);
  expect(app.issue.projectIssues.groups).toBeUndefined();
  expect(app.issue.issues.getIssueById("x")).toBeUndefined();
});

it("assigneeNameSortKeepsInactiveMembersAndWaitsForEveryProfile", async () => {
  const former = membershipOf("Alpha", { is_active: false }, "ws"),
    current = membershipOf("Zebra", {}, "ws");
  const request = await requestedIssue(
    nerve,
    () =>
      app.issue.projectIssues.fetchIssues("ws", "A", {
        limit: 10,
        query: { group_by: undefined, order_by: "assignee_name" },
      }),
    ["GET", "/api/v0/projects/A/issues"]
  );
  request.call.answer(
    json(200, issuePageOf([listIssue("x", 1, { assignee_ids: [current.member.id, former.member.id] })]))
  );
  await until(() => nerve.calls.length === 2, "workspace profiles");
  expect(nerve.calls[1]).toMatchObject({ path: "/api/v0/workspaces/ws/members" });
  nerve.calls[1]!.answer(json(200, { data: [former, current] }));
  await request.promise;
  expect(app.issue.projectIssues.groups?.get("")?.rows[0]?.key).toBe("alpha");
});

it("returns the required directory's HTTP refusal without publishing the page", async () => {
  const request = await requestedIssue(
    nerve,
    () =>
      app.issue.projectIssues.fetchIssues("ws", "A", {
        limit: 10,
        query: { order_by: "state_name" },
      }),
    ["GET", "/api/v0/projects/A/issues"]
  );
  request.call.answer(json(200, issuePageOf([listIssue("x", 1, { state_id: "missing" })])));
  await until(() => nerve.calls.length === 2, "required states");
  const refused = expect(request.promise).rejects.toMatchObject({ status: 403, problem: { code: "forbidden" } });
  nerve.calls[1]!.answer(problem(403, "forbidden"));
  await refused;
  expect(app.issue.projectIssues.groups).toBeUndefined();
  expect(app.issue.issues.held("x")).toBeUndefined();
  expect(app.issue.projectIssues.getIssueLoader()).not.toBe("init-loader");
});
