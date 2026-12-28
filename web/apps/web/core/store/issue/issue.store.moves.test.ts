/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// A work item whose place in its lists is inferred, or changed by someone else: which groups are read again, how often,
// and what the lists say until then.
import { expect, it, vi } from "vitest";
import { issueDetailOf, issueOf, issuePageOf, requestedIssue } from "./fake-issues";
import { wholeView } from "./fake-issue-tab";
import { json, noContent, problem } from "@/lib/auth/fake-nerve";
import { track, until } from "@/lib/auth/fake-time";
import { IssueListBinding } from "./helpers/issue-list-binding";
import { loadProjects, projectOf } from "@/store/project/fake-projects";
import { tab, version, accept, list, load, inferredMove } from "./fake-moved-issue";

it("reads a moved work item once more for all its lists, and does not send the move again", async () => {
  const { first, second, after } = await inferredMove();
  const gets = tab.nerve.calls.filter((call) => call.path === "/api/v0/issues/x" && call.method === "GET");
  expect(gets).toHaveLength(1);
  expect(tab.app.issue.issues.getIssueById("x")).toEqual(after);
  gets[0]!.answer(problem(403, "forbidden"));
  await until(() => !!first.error && !!second.error, "verification refusal");
  expect(tab.app.issue.issues.getIssueById("x")).toBeUndefined();
  expect(tab.nerve.calls.filter((call) => call.method === "PATCH")).toHaveLength(1);
  const retry = wholeView(first).retryFailed();
  await until(
    () => tab.nerve.calls.filter((call) => call.path === "/api/v0/issues/x" && call.method === "GET").length === 2,
    "explicit retry GET"
  );
  tab.nerve.calls.at(-1)!.answer(json(200, after));
  // and then the list, which had counted the move by inference
  const lists = () => tab.nerve.to("/api/v0/projects/A/issues");
  await until(() => lists().length === 3, "the list");
  lists()[2]!.answer(json(200, issuePageOf([after])));
  await retry;
  expect(wholeView(first).due()).toEqual([]);
  expect(tab.app.issue.issues.getIssueDetailById("x")?.state_id).toBe("B");
  expect(first.error).toBeUndefined();
  expect(second.error).toBeUndefined();
  expect(tab.nerve.calls.filter((call) => call.method === "PATCH")).toHaveLength(1);
});

it.each([403, 404])(
  "an explicit retry asks nerve for the work item again, once, though a list's read from before it is still out (%s)",
  async (status) => {
    const first = list();
    const second = list(20);
    await load(first, issuePageOf([issueOf("x")]));
    const gets = () => tab.nerve.to("/api/v0/issues/x");
    const reads = () => tab.nerve.to("/api/v0/projects/A/issues");
    const failed = await requestedIssue(tab.nerve, () => tab.app.issue.issues.refreshAuthoritative("x"), [
      "GET",
      "/api/v0/issues/x",
    ]);
    const slow = await requestedIssue(tab.nerve, () => second.fetchFirst(), ["GET", "/api/v0/projects/A/issues"]);
    const failure = track(failed.promise);
    failed.call.answer(problem(status, "refused"));
    await until(() => failure.settled, "the refusal");
    expect(failure.error).toEqual(status === 404 ? undefined : expect.objectContaining({ status }));
    expect(tab.app.issue.issues.getIssueById("x")).toBeUndefined();
    const retries = [track(wholeView(first).retryFailed()), track(wholeView(first).retryFailed())];
    await vi.advanceTimersByTimeAsync(10);
    expect(gets()).toHaveLength(2);
    expect(retries.map(({ settled }) => settled)).toEqual([false, false]);
    // sent before the refusal, the other list's page is not taken, and asked for once more
    slow.call.answer(json(200, issuePageOf([issueOf("x")])));
    await until(() => reads().length === 3, "the other list's page, once more");
    expect(tab.app.issue.issues.getIssueById("x")).toBeUndefined();
    gets()[1]!.answer(json(200, issueDetailOf("x")));
    // the list that had it is read again, once for both, where nerve had said that it was gone
    const read = status === 404 ? 4 : 3;
    await until(() => reads().length === read, "the list");
    if (status === 404) reads()[3]!.answer(json(200, issuePageOf([issueOf("x")])));
    await until(() => retries.every(({ settled }) => settled), "the retries");
    expect([...retries.map(({ error }) => error), first.error]).toEqual([undefined, undefined, undefined]);
    expect(tab.app.issue.issues.getIssueDetailById("x")?.id).toBe("x");
    reads()[2]!.answer(json(200, issuePageOf([issueOf("x")])));
    await slow.promise;
    expect(second.group()?.rows.map((row) => row.id)).toEqual(["x"]);
    await vi.advanceTimersByTimeAsync(10);
    expect([gets().length, reads().length]).toEqual([2, read]);
  }
);

it.each([404, 403, 500])(
  "verification %s rejects all already issued evidence, including equal-version late pages, which are asked for again",
  async (status) => {
    const { first, second, after } = await inferredMove();
    const gets = () => tab.nerve.to("/api/v0/issues/x").filter(({ method }) => method === "GET");
    const old = await requestedIssue(tab.nerve, () => first.fetchFirst(), ["GET", "/api/v0/projects/A/issues"]);
    const token = tab.app.issue.captureRead();
    gets()[0]!.answer(problem(status, "refused"));
    await vi.advanceTimersByTimeAsync(1);
    tab.app.issue.acceptListIssues([after], token);
    expect(tab.app.issue.issues.getIssueById("x")).toBeUndefined();
    const at = tab.nerve.calls.length;
    old.call.answer(json(200, issuePageOf([after])));
    await until(() => tab.nerve.calls.length === at + 1, "the page, once more");
    expect(tab.app.issue.issues.getIssueById("x")).toBeUndefined();
    tab.nerve.calls[at]!.answer(json(200, issuePageOf([])));
    await old.promise.catch((error: unknown) => error);
    expect([first.group()?.rows, first.total, wholeView(first).due()]).toEqual([[], 0, []]);
    expect(wholeView(second).due(), "still to be read again").toEqual([null]);
    expect(tab.app.issue.issues.getIssueById("x")).toBeUndefined();
    expect(first.error).toEqual(status === 404 ? undefined : expect.objectContaining({ status }));
    expect(gets()).toHaveLength(1);
    accept(after);
    expect(tab.app.issue.issues.getIssueDetailById("x")?.id).toBe("x");
  }
);

it("says its counts are not confirmed while the move is inferred, and reads nothing more once the session has gone", async () => {
  const { first, after } = await inferredMove();
  expect(wholeView(first).due()).toEqual([null]);
  const count = tab.nerve.calls.length;
  tab.app.dispose();
  tab.nerve.calls.find((call) => call.path === "/api/v0/issues/x" && call.method === "GET")!.answer(json(200, after));
  await vi.advanceTimersByTimeAsync(1);
  expect(tab.nerve.calls).toHaveLength(count);
  expect(first.error).toBeUndefined();
  expect(() => tab.app.issue.captureRead()).toThrow();
});

it("has the group left and the group joined read again as someone else moves a work item", async () => {
  const binding = list();
  const before = { ...issueOf("x"), state_id: "A" };
  await load(binding, {
    total: 1,
    groups: [
      { key: "A", total: 1, data: [before], next_cursor: null },
      { key: "B", total: 0, data: [], next_cursor: null },
    ],
  });
  accept({ ...before, state_id: "B", updated_at: version(3) });
  expect(binding.group("A")?.stale).toBe(true);
  expect(binding.group("B")?.stale).toBe(true);
});

it("has nothing read again for the user's own move, whose read is out", async () => {
  const binding = list();
  const before = { ...issueOf("x"), state_id: "A" };
  await load(binding, {
    total: 1,
    groups: [
      { key: "A", total: 1, data: [before], next_cursor: null },
      { key: "B", total: 0, data: [], next_cursor: null },
    ],
  });
  const writing = await requestedIssue(
    tab.nerve,
    () => tab.app.issue.writes.updateIssue("x", () => ({ state_id: "B" }), undefined, tab.app.issue.scope("ws", "A")),
    ["PATCH", "/api/v0/issues/x"]
  );
  const after = { ...issueDetailOf("x"), state_id: "B", updated_at: version(3) };
  accept(after);
  expect(binding.group("A")?.stale).toBe(false);
  expect(binding.group("B")?.stale).toBe(false);
  writing.call.answer(json(200, after));
  await writing.promise;
  expect(binding.group("A")?.total).toBe(0);
  expect(binding.group("B")?.total).toBe(1);
});

it("someone else's move, read while a change of the work item is out that nerve then refuses, has its groups read again", async () => {
  const binding = list();
  const before = { ...issueOf("x"), state_id: "A" };
  await load(binding, {
    total: 2,
    groups: [
      { key: "A", total: 1, data: [before], next_cursor: null },
      { key: "B", total: 1, data: [{ ...issueOf("b"), state_id: "B" }], next_cursor: null },
    ],
  });
  const renaming = () =>
    requestedIssue(
      tab.nerve,
      () => tab.app.issue.writes.updateIssue("x", () => ({ name: "mine" }), undefined, tab.app.issue.scope("ws", "A")),
      ["PATCH", "/api/v0/issues/x"]
    );
  const refused = async ({ call, result }: Awaited<ReturnType<typeof renaming>>) => {
    call.answer(problem(403, "forbidden"));
    await until(() => result.settled, "the refusal");
    expect(result.error).toMatchObject({ status: 403 });
  };
  await refused(await renaming());
  expect(wholeView(binding).due(), "nothing has moved").toEqual([]);
  const writing = await renaming();
  accept({ ...before, state_id: "B", updated_at: version(3) });
  expect(wholeView(binding).due(), "nerve's answer to the change may tell").toEqual([]);
  await refused(writing);
  expect(wholeView(binding).due()).toEqual([{ group: "A" }, { group: "B" }]);
});

it("has only the project's lists read again as a work item is deleted whose sub-work items it does not know", async () => {
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [
    tab.project,
    projectOf("B", tab.workspace.id, { id: "B" }),
  ]);
  const a = list();
  const b = new IssueListBinding(tab.app.issue, {
    scope: "project",
    workspaceID: "id-ws",
    workspaceSlug: "ws",
    projectID: "B",
    query: {},
  });
  await load(a, issuePageOf([issueOf("parent")]));
  const readingB = await requestedIssue(tab.nerve, () => b.fetchFirst(), ["GET", "/api/v0/projects/B/issues"]);
  const token = tab.app.issue.captureRead();
  const deleting = await requestedIssue(
    tab.nerve,
    () => tab.app.issue.writes.deleteIssue("parent", tab.app.issue.scope("ws", "A")),
    ["DELETE", "/api/v0/issues/parent"]
  );
  deleting.call.answer(noContent());
  await deleting.promise;
  tab.app.issue.acceptListIssues([{ ...issueOf("unknown"), parent_id: "parent" }], token);
  readingB.call.answer(json(200, issuePageOf([issueOf("other", "B")])));
  await readingB.promise;
  expect(tab.app.issue.issues.getIssueById("unknown")).toBeUndefined();
  expect([wholeView(a).due(), wholeView(b).due()]).toEqual([[null], []]);
  expect(b.group()?.total).toBe(1);
});

it("shows no work item it holds of a public project the user is no member of", async () => {
  accept(issueDetailOf("x"));
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [
    { ...tab.project, member_role: null, network: 2 },
  ]);
  expect(tab.app.projectRoot.project.getProjectById("A")).toBeDefined();
  expect(tab.app.issue.issues.getIssueById("x")).toBeUndefined();
});

it("a list that counted a move by inference is read again once displayed, not by the verification itself", async () => {
  const { first, after } = await inferredMove();
  const count = tab.nerve.calls.length;
  tab.nerve.calls.at(-1)!.answer(json(200, after));
  await vi.advanceTimersByTimeAsync(1);
  expect(tab.nerve.calls).toHaveLength(count);
  const displayed = await requestedIssue(tab.nerve, () => first.refreshStale([{ group: "B" }]), [
    "GET",
    "/api/v0/projects/A/issues",
  ]);
  expect(displayed.call.query.group_key, "the whole of it").toBeUndefined();
  displayed.call.answer(json(200, issuePageOf([after])));
  await displayed.promise;
  expect([first.total, wholeView(first).due()]).toEqual([1, []]);
});

it("reads once for the parts of a list read at once", async () => {
  const binding = new IssueListBinding(tab.app.issue, {
    scope: "project",
    workspaceSlug: "ws",
    workspaceID: "id-ws",
    projectID: "A",
    query: { group_by: "state_id", order_by: "sort_order" },
  });
  const x = { ...issueOf("x"), state_id: "A", sort_order: 5 };
  const y = { ...issueOf("y"), state_id: "B", sort_order: 5 };
  await load(binding, {
    total: 2,
    groups: [x, y].map((one) => ({ key: one.state_id, total: 1, data: [one], next_cursor: null })),
  });
  accept({ ...x, sort_order: 6, updated_at: version(2) });
  accept({ ...y, sort_order: 6, updated_at: version(2) });
  const writing = await requestedIssue(
    tab.nerve,
    () => tab.app.issue.writes.updateIssue("x", () => ({ state_id: "B" }), undefined, tab.app.issue.scope("ws", "A")),
    ["PATCH", "/api/v0/issues/x"]
  );
  const refreshing = binding.refreshStale([{ group: "A" }, { group: "B" }]);
  await until(() => tab.nerve.calls.length === 4, "parallel parts");
  writing.call.answer(json(200, { ...issueDetailOf("x"), state_id: "B", updated_at: version(3) }));
  await writing.promise;
  // neither has x: which of its change and the reads nerve made first, only x itself tells
  tab.nerve.calls[2]!.answer(json(200, issuePageOf([])));
  tab.nerve.calls[3]!.answer(json(200, issuePageOf([])));
  await vi.advanceTimersByTimeAsync(1);
  const gets = tab.nerve.calls.filter((call) => call.method === "GET" && call.path === "/api/v0/issues/x");
  expect(gets).toHaveLength(1);
  const rejected = expect(refreshing).rejects.toMatchObject({ status: 500 });
  gets[0]!.answer(problem(500, "internal"));
  await rejected;
  await vi.advanceTimersByTimeAsync(1);
  expect(tab.nerve.calls).toHaveLength(5);
});

it("a verified work item stays shown though its list could not be read again", async () => {
  const { first, after } = await inferredMove();
  tab.nerve.calls.at(-1)!.answer(json(200, after));
  await vi.advanceTimersByTimeAsync(1);
  const again = await requestedIssue(tab.nerve, () => wholeView(first).refreshStale(), [
    "GET",
    "/api/v0/projects/A/issues",
  ]);
  const refusal = track(again.promise);
  again.call.answer(problem(500, "internal"));
  await until(() => refusal.settled, "the list's refusal");
  expect([refusal.error, first.error]).toEqual([
    expect.objectContaining({ status: 500 }),
    expect.objectContaining({ status: 500 }),
  ]);
  expect(tab.app.issue.issues.getIssueDetailById("x")).toEqual(after);
  expect([first.value?.stale, wholeView(first).due()], "to be read again, but by a retry alone").toEqual([true, []]);
});

it("asks once more, no oftener, when a work item's read is older than what it has", async () => {
  accept({ ...issueOf("x"), updated_at: version(3) });
  const reading = await requestedIssue(tab.nerve, () => tab.app.issue.issues.refreshAuthoritative("x"), [
    "GET",
    "/api/v0/issues/x",
  ]);
  reading.call.answer(json(200, { ...issueDetailOf("x"), updated_at: version(1) }));
  await vi.advanceTimersByTimeAsync(1);
  expect(tab.nerve.calls).toHaveLength(2);
  tab.nerve.calls[1]!.answer(json(200, { ...issueDetailOf("x"), updated_at: version(2) }));
  expect(await reading.promise).toBeUndefined();
  await vi.advanceTimersByTimeAsync(1);
  expect(tab.nerve.calls).toHaveLength(2);
  expect(tab.app.issue.issues.getIssueDetailById("x")).toBeUndefined();
  expect(tab.app.issue.verification.refusal(list())).toBeInstanceOf(Error);
});

it("ends the read of a moved work item as it is deleted, and an old answer starts none", async () => {
  const { after } = await inferredMove();
  const oldGet = tab.nerve.calls.at(-1)!;
  const deleting = await requestedIssue(
    tab.nerve,
    () => tab.app.issue.writes.deleteIssue("x", tab.app.issue.scope("ws", "A")),
    ["DELETE", "/api/v0/issues/x"]
  );
  deleting.call.answer(noContent());
  await deleting.promise;
  expect(tab.app.issue.verification.isUnsettled("x")).toBe(false);
  oldGet.answer(json(200, after));
  await vi.advanceTimersByTimeAsync(1);
  expect(tab.nerve.calls).toHaveLength(5);
  expect(tab.app.issue.issues.getIssueById("x")).toBeUndefined();
});
