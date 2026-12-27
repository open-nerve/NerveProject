/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { autorun } from "mobx";
import { issueDetailOf, issueOf, issuePageOf, issueStoreTab, requestedIssue, wholeView } from "./fake-issues";
import { json, noContent, problem } from "@/lib/auth/fake-nerve";
import { track, until } from "@/lib/auth/fake-time";
import { IssueListBinding } from "./helpers/issue-list-binding";
import { loadProject, loadProjects, projectOf } from "@/store/project/fake-projects";
vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: {}, publicClient: {} }));
let tab: Awaited<ReturnType<typeof issueStoreTab>>;
beforeEach(async () => {
  vi.useFakeTimers();
  tab = await issueStoreTab();
});
afterEach(() => {
  tab.app.dispose();
  vi.useRealTimers();
});
const version = (n: number) => `2026-10-28T00:00:00.00000000${n}Z`;
const accept = (issue: ReturnType<typeof issueOf>) =>
  tab.app.issue.acceptListIssues([issue], tab.app.issue.captureRead());
const list = (limit = 10) =>
  new IssueListBinding(tab.app.issue, {
    scope: "project",
    workspaceSlug: "ws",
    workspaceID: "id-ws",
    projectID: "A",
    query: { group_by: "state_id", order_by: "sort_order", limit },
  });
const load = async (binding: IssueListBinding, page: unknown) => {
  const read = await requestedIssue(tab.nerve, () => binding.fetchFirst(), ["GET", "/api/v0/projects/A/issues"]);
  read.call.answer(json(200, page));
  return read.promise;
};

it("latestServerVersionWinsAcrossAnswerOrder", () => {
  accept({ ...issueOf("x"), name: "new", updated_at: version(2) });
  accept({ ...issueOf("x"), name: "old", updated_at: version(1) });
  expect(tab.app.issue.issues.getIssueById("x")?.name).toBe("new");
});

it("a changed attachment count has the list it orders read again, no other, and survives a late old response", async () => {
  const before = { ...issueOf("x"), state_id: "A", attachment_count: 1, updated_at: version(1) };
  const page = { total: 1, groups: [{ key: "A", total: 1, data: [before], next_cursor: null }] };
  const inPlace = list();
  const byCount = new IssueListBinding(tab.app.issue, {
    ...inPlace.scope,
    scope: "project",
    projectID: "A",
    query: { group_by: "state_id", order_by: "-attachment_count" },
  });
  await load(inPlace, page);
  await load(byCount, page);
  const reading = await requestedIssue(tab.nerve, () => byCount.fetchFirst(), ["GET", "/api/v0/projects/A/issues"]);
  accept({ ...before, attachment_count: 3, updated_at: version(2) });
  reading.call.answer(json(200, page));
  await reading.promise;
  expect(tab.app.issue.issues.getIssueById("x")?.attachment_count).toBe(3);
  expect([wholeView(inPlace).due(), wholeView(byCount).due()]).toEqual([[], [{ group: "A" }]]);
});
it("listKeepsConfirmedDescription", () => {
  accept({ ...issueDetailOf("x"), updated_at: version(1) });
  accept({ ...issueOf("x"), name: "new", updated_at: version(2) });
  expect(tab.app.issue.issues.getIssueDetailById("x")?.description_html).toBe("<p>Server detail</p>");
  expect(tab.app.issue.issues.getIssueById("x")?.name).toBe("new");
});
it("staleFirstDetailDoesNotFillDescription", () => {
  accept({ ...issueOf("x"), name: "new", updated_at: version(2) });
  accept({ ...issueDetailOf("x"), name: "old", updated_at: version(1) });
  expect(tab.app.issue.issues.getIssueDetailById("x")).toBeUndefined();
  expect(tab.app.issue.issues.getIssueById("x")?.name).toBe("new");
});
it("foreignRootReadTokenIsRejected", async () => {
  const other = await issueStoreTab();
  tab.app.issue.acceptListIssues([issueDetailOf("x")], other.app.issue.captureRead());
  expect(tab.app.issue.issues.getIssueById("x")).toBeUndefined();
  other.app.dispose();
  accept(issueDetailOf("x"));
  expect(tab.app.issue.issues.getIssueById("x")?.id).toBe("x");
});
it("confirmedDeleteCannotBeResurrected", async () => {
  const binding = list();
  await load(binding, issuePageOf([issueOf("x")]));
  const reading = await requestedIssue(tab.nerve, () => binding.fetchFirst(), ["GET", "/api/v0/projects/A/issues"]);
  const oldToken = tab.app.issue.captureRead();
  const deleting = await requestedIssue(
    tab.nerve,
    () => tab.app.issue.writes.deleteIssue("x", tab.app.issue.scope("ws", "A")),
    ["DELETE", "/api/v0/issues/x"]
  );
  deleting.call.answer(noContent());
  await deleting.promise;
  reading.call.answer(json(200, issuePageOf([issueOf("x")])));
  await reading.promise;
  tab.app.issue.acceptListIssues([issueDetailOf("x")], oldToken);
  accept({ ...issueDetailOf("x"), updated_at: version(9) });
  expect(tab.app.issue.issues.getIssueById("x")).toBeUndefined();
  expect(binding.group()?.rows).toEqual([]);
  expect(binding.group()?.total).toBe(0);
  await load(binding, issuePageOf([issueOf("x")]));
  expect(binding.group()?.rows).toEqual([]);
  expect(binding.group()?.total).toBe(0);
});

// A page received while PATCH is out proves absence at the old position, but excludes the new position.
async function inferredMove() {
  const first = list();
  const second = list(20);
  const before = { ...issueOf("x"), state_id: "A", sort_order: 5 };
  accept(before);
  const writing = await requestedIssue(
    tab.nerve,
    () =>
      tab.app.issue.writes.updateIssue(
        "x",
        () => ({ state_id: "B", sort_order: 20 }),
        undefined,
        tab.app.issue.scope("ws", "A")
      ),
    ["PATCH", "/api/v0/issues/x"]
  );
  const page = {
    total: 10,
    groups: [
      { key: "A", total: 4, data: [], next_cursor: null },
      { key: "B", total: 6, data: [{ ...issueOf("b"), state_id: "B", sort_order: 10 }], next_cursor: "next" },
    ],
  };
  await load(first, page);
  await load(second, page);
  const after = { ...issueDetailOf("x"), state_id: "B", sort_order: 20, updated_at: version(2) };
  writing.call.answer(json(200, after));
  await writing.promise;
  await vi.advanceTimersByTimeAsync(1);
  return { first, second, after };
}
it("directConfirmImmediatelyVerifiesAcrossCopiesWithoutResendingWrite", async () => {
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

it("pendingInferenceMarksCountsUnconfirmedAndRetirementStopsFollowups", async () => {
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

it("thirdPartyMembershipMarksOldAndNewGroups", async () => {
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

it("ownPendingReadDoesNotMarkStale", async () => {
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

it("unknownDescendantsRefreshOnlyTheirProject", async () => {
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

it("publicProjectWithoutMembershipCannotExposeCachedIssue", async () => {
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

it("parallelPartsShareOneVerificationRound", async () => {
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

it("refusedDeleteDoesNotCreateTombstoneAndArchiveIsReversible", async () => {
  accept(issueDetailOf("x"));
  const scope = tab.app.issue.scope("ws", "A");
  const deleting = await requestedIssue(tab.nerve, () => tab.app.issue.writes.deleteIssue("x", scope), [
    "DELETE",
    "/api/v0/issues/x",
  ]);
  const refused = expect(deleting.promise).rejects.toMatchObject({ status: 403 });
  deleting.call.answer(problem(403, "forbidden"));
  await refused;
  expect(tab.app.issue.issues.getIssueById("x")?.id).toBe("x");
  const archiving = await requestedIssue(tab.nerve, () => tab.app.issue.writes.archiveIssue("x", scope), [
    "POST",
    "/api/v0/issues/x/archive",
  ]);
  archiving.call.answer(
    json(200, { ...issueDetailOf("x"), archived_at: "2026-10-29T00:00:00Z", updated_at: version(2) })
  );
  await archiving.promise;
  const restoring = await requestedIssue(tab.nerve, () => tab.app.issue.writes.unarchiveIssue("x", scope), [
    "POST",
    "/api/v0/issues/x/unarchive",
  ]);
  restoring.call.answer(json(200, { ...issueDetailOf("x"), updated_at: version(3) }));
  await restoring.promise;
  expect(tab.app.issue.issues.getIssueById("x")?.archived_at).toBeNull();
});

it("treeDeleteDiscardsWholeProfilePageAndKnownDescendants", async () => {
  accept(issueOf("parent"));
  accept({ ...issueOf("child"), parent_id: "parent" });
  const binding = new IssueListBinding(tab.app.issue, {
    scope: "member",
    workspaceSlug: "ws",
    workspaceID: "id-ws",
    userID: "actor",
    query: { relation: "created" },
  });
  const reading = await requestedIssue(tab.nerve, () => binding.fetchFirst(), [
    "GET",
    "/api/v0/workspaces/ws/members/actor/issues",
  ]);
  const deleting = await requestedIssue(
    tab.nerve,
    () => tab.app.issue.writes.deleteIssue("parent", tab.app.issue.scope("ws", "A")),
    ["DELETE", "/api/v0/issues/parent"]
  );
  deleting.call.answer(noContent());
  await deleting.promise;
  reading.call.answer(json(200, issuePageOf([issueOf("unknown"), issueOf("other", "B")])));
  await until(() => tab.nerve.calls.length === 3 || reading.result.settled, "the page sent again");
  expect(binding.reconciled.value).toBeUndefined();
  tab.nerve.calls[2]!.answer(json(200, issuePageOf([])));
  expect((await reading.promise)?.total).toBe(0);
  expect(tab.app.issue.issues.getIssueById("child")).toBeUndefined();
  expect(tab.app.issue.issues.getIssueById("unknown")).toBeUndefined();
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

it("authoritativeFirstStaleDetailGetsOnlyOneFreshRetry", async () => {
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

it("confirmedDeleteEndsPendingVerificationAndOldGetCannotScheduleFollowup", async () => {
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

it("SessionChangedDeleteDoesNotCreateTombstone", async () => {
  accept(issueDetailOf("x"));
  const deleting = await requestedIssue(
    tab.nerve,
    () => tab.app.issue.writes.deleteIssue("x", tab.app.issue.scope("ws", "A")),
    ["DELETE", "/api/v0/issues/x"]
  );
  tab.app.dispose();
  const refused = expect(deleting.promise).rejects.toBeDefined();
  deleting.call.answer(noContent());
  await refused;
  expect(tab.app.issue.issues.held("x")).not.toBeNull();
  expect(tab.nerve.calls).toHaveLength(1);
});

it.each([200, 403, 404, 500])(
  "R06 authoritative retry after permission recovery does not join old in-flight GET (%s)",
  async (status) => {
    await loadProject(tab.nerve, tab.app.projectRoot.project, tab.project);
    accept(issueOf("x"));
    const old = await requestedIssue(tab.nerve, () => tab.app.issue.issues.refreshAuthoritative("x"), [
      "GET",
      "/api/v0/issues/x",
    ]);
    await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, []);
    await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [tab.project]);
    const before = tab.nerve.calls.length;
    const fresh = track(tab.app.issue.issues.refreshAuthoritative("x"));
    await vi.advanceTimersByTimeAsync(20);
    expect.soft(tab.nerve.calls.length).toBe(before + 1);
    if (tab.nerve.calls.length > before) {
      tab.nerve.calls.at(-1)!.answer(json(200, { ...issueDetailOf("x"), name: "fresh" }));
      await until(() => fresh.settled, "fresh verification");
    }
    old.call.answer(status === 200 ? json(200, { ...issueDetailOf("x"), name: "old" }) : problem(status, "refused"));
    await old.promise;
    expect.soft(tab.app.issue.issues.getIssueById("x")?.name).toBe("fresh");
  }
);

it("a fresh list row after permission recovery does not reveal an old detail description", async () => {
  accept(issueDetailOf("x"));
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, []);
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [tab.project]);
  expect(tab.app.issue.issues.getIssueById("x")).toBeUndefined();
  accept(issueOf("x"));
  expect(tab.app.issue.issues.getIssueById("x")?.id).toBe("x");
  expect(tab.app.issue.issues.getIssueDetailById("x")).toBeUndefined();
});

it("a confirmed create sent under restored permission becomes visible", async () => {
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, []);
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [tab.project]);
  const create = await requestedIssue(
    tab.nerve,
    () =>
      tab.app.issue.writes.createIssue(
        { workspaceSlug: "ws", workspaceID: tab.workspace.id, projectID: "A" },
        { name: "new" }
      ),
    ["POST", "/api/v0/projects/A/issues"]
  );
  create.call.answer(json(201, issueDetailOf("new")));
  await create.promise;
  expect(tab.app.issue.issues.getIssueById("new")?.id).toBe("new");
});

it("an old in-flight write does not gain fresh permission proof, while a new confirmed update does", async () => {
  accept(issueOf("x"));
  const old = await requestedIssue(
    tab.nerve,
    () =>
      tab.app.issue.writes.updateIssue("x", () => ({ name: "old-write" }), undefined, tab.app.issue.scope("ws", "A")),
    ["PATCH", "/api/v0/issues/x"]
  );
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, []);
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [tab.project]);
  old.call.answer(json(200, { ...issueDetailOf("x"), name: "old-write", updated_at: version(2) }));
  await old.promise;
  expect(tab.app.issue.issues.getIssueById("x")).toBeUndefined();
  accept({ ...issueOf("x"), updated_at: version(2) });
  const fresh = await requestedIssue(
    tab.nerve,
    () =>
      tab.app.issue.writes.updateIssue("x", () => ({ name: "fresh-write" }), undefined, tab.app.issue.scope("ws", "A")),
    ["PATCH", "/api/v0/issues/x"]
  );
  fresh.call.answer(json(200, { ...issueDetailOf("x"), name: "fresh-write", updated_at: version(3) }));
  await fresh.promise;
  expect(tab.app.issue.issues.getIssueById("x")?.name).toBe("fresh-write");
});

it("does not start an authoritative read while the known issue's project is unavailable", async () => {
  accept(issueOf("x"));
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, []);
  const before = tab.nerve.calls.length;
  const read = track(tab.app.issue.issues.refreshAuthoritative("x"));
  await vi.advanceTimersByTimeAsync(20);
  expect.soft(tab.nerve.calls).toHaveLength(before);
  expect.soft(read.settled).toBe(true);
  if (tab.nerve.calls.length > before) tab.nerve.calls.at(-1)!.answer(problem(403, "forbidden"));
});

it.each([
  { page: "of no project", projectId: undefined },
  { page: "of another project", projectId: "unknown" },
])("reads a work item not held on a page $page, and has it only if its own project is the user's", async (one) => {
  tab.app.router.setQuery({ workspaceSlug: "ws", projectId: one.projectId });
  const { issues } = tab.app.issue;
  for (const [id, project, isHis] of [
    ["mine", "A", true],
    ["theirs", "elsewhere", false],
  ] as const) {
    // oxlint-disable-next-line no-await-in-loop -- One after the other.
    const read = await requestedIssue(tab.nerve, () => issues.refreshAuthoritative(id), [
      "GET",
      `/api/v0/issues/${id}`,
    ]);
    read.call.answer(json(200, issueDetailOf(id, project)));
    // oxlint-disable-next-line no-await-in-loop
    expect((await read.promise)?.id).toBe(isHis ? id : undefined);
    expect(issues.getIssueById(id)?.id).toBe(isHis ? id : undefined);
  }
});

it("a verification queued before observed permission ABA does not issue a duplicate after recovery", async () => {
  accept(issueOf("x"));
  const old = track(tab.app.issue.issues.refreshAuthoritative("x"));
  tab.app.projectRoot.project.confirmProject(tab.project, (project) => ({ ...project, member_role: null }));
  tab.app.projectRoot.project.confirmProject(tab.project, (project) => ({ ...project, member_role: 15 }));
  const fresh = track(tab.app.issue.issues.refreshAuthoritative("x"));
  await vi.advanceTimersByTimeAsync(20);
  const reads = tab.nerve.to("/api/v0/issues/x");
  expect.soft(reads).toHaveLength(1);
  for (const read of reads) read.answer(json(200, issueDetailOf("x")));
  await until(() => old.settled && fresh.settled, "both verifications");
  expect(tab.app.issue.issues.getIssueDetailById("x")?.id).toBe("x");
});

it.each([false, true])(
  "old write after a recovered read keeps proof bound to the selected value (older=%s)",
  async (older) => {
    accept(issueOf("x"));
    const old = await requestedIssue(
      tab.nerve,
      () =>
        tab.app.issue.writes.updateIssue("x", () => ({ name: "old-write" }), undefined, tab.app.issue.scope("ws", "A")),
      ["PATCH", "/api/v0/issues/x"]
    );
    await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, []);
    await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [tab.project]);
    const fresh = await requestedIssue(
      tab.nerve,
      () => tab.app.issue.projectIssues.fetchIssues("ws", "A", { limit: 10 }),
      ["GET", "/api/v0/projects/A/issues"]
    );
    fresh.call.answer(json(200, issuePageOf([{ ...issueOf("x"), name: "fresh", updated_at: version(older ? 2 : 1) }])));
    await fresh.promise;
    expect(tab.app.issue.issues.getIssueById("x")?.name).toBe("fresh");
    const observed: (string | undefined)[] = [];
    const dispose = autorun(() => observed.push(tab.app.issue.issues.getIssueDetailById("x")?.description_html));
    old.call.answer(
      json(200, {
        ...issueDetailOf("x"),
        name: "old-write",
        updated_at: version(1),
        description_html: "<p>old permission detail</p>",
      })
    );
    try {
      await old.promise;
      expect(observed).not.toContain("<p>old permission detail</p>");
    } finally {
      dispose();
    }
    expect(tab.app.issue.issues.getIssueDetailById("x")).toBeUndefined();
    expect(tab.app.issue.issues.getIssueById("x")?.name).toBe("fresh");
  }
);

it.each([1, 2, 3])("retains the recovered whole and its usable list after an old write (version=%s)", async (n) => {
  accept(issueOf("x"));
  const old = await requestedIssue(
    tab.nerve,
    () =>
      tab.app.issue.writes.updateIssue("x", () => ({ name: "old-write" }), undefined, tab.app.issue.scope("ws", "A")),
    ["PATCH", "/api/v0/issues/x"]
  );
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, []);
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [tab.project]);
  const fresh = await requestedIssue(
    tab.nerve,
    () => tab.app.issue.projectIssues.fetchIssues("ws", "A", { limit: 10 }),
    ["GET", "/api/v0/projects/A/issues"]
  );
  fresh.call.answer(json(200, issuePageOf([{ ...issueOf("x"), name: "fresh", updated_at: version(2) }])));
  await fresh.promise;
  const projectList = tab.app.issue.projectIssues;
  old.call.answer(
    json(200, { ...issueDetailOf("x"), name: "old-write", updated_at: version(n), description_html: "old detail" })
  );
  await old.promise;
  expect.soft(tab.app.issue.issues.getIssueById("x")?.name).toBe("fresh");
  expect.soft(tab.app.issue.issues.getIssueDetailById("x")).toBeUndefined();
  expect.soft(projectList.getIssueIds()).toEqual(["x"]);
  expect.soft(projectList.total).toBe(1);
  expect.soft(projectList.getPaginationData()?.rows.map((row) => row.id)).toEqual(["x"]);
  expect.soft(projectList.getPaginationData()?.stale).toBe(false);
  expect.soft(projectList.currentList!.error).toBeUndefined();
  expect.soft(projectList.currentList!.verifying).toBe(false);
  const before = tab.nerve.calls.length;
  await wholeView(projectList.currentList!).refreshStale();
  await vi.advanceTimersByTimeAsync(100);
  expect.soft(tab.nerve.calls).toHaveLength(before);
  expect.soft(tab.nerve.calls.filter((call) => call.method === "PATCH")).toHaveLength(1);
  const current = await requestedIssue(
    tab.nerve,
    () =>
      tab.app.issue.writes.updateIssue(
        "x",
        () => ({ name: "current-write" }),
        undefined,
        tab.app.issue.scope("ws", "A")
      ),
    ["PATCH", "/api/v0/issues/x"]
  );
  current.call.answer(
    json(200, {
      ...issueDetailOf("x"),
      name: "current-write",
      updated_at: version(4),
      description_html: "current detail",
    })
  );
  await current.promise;
  expect(tab.app.issue.issues.getIssueDetailById("x")?.description_html).toBe("current detail");
});

it("a current whole replaces an unproved newer stale write when the old write arrives first", async () => {
  accept({ ...issueOf("x"), updated_at: version(3) });
  const old = await requestedIssue(
    tab.nerve,
    () =>
      tab.app.issue.writes.updateIssue("x", () => ({ name: "old-write" }), undefined, tab.app.issue.scope("ws", "A")),
    ["PATCH", "/api/v0/issues/x"]
  );
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, []);
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [tab.project]);
  old.call.answer(
    json(200, { ...issueDetailOf("x"), name: "old-write", updated_at: version(3), description_html: "old detail" })
  );
  await old.promise;
  expect(tab.app.issue.issues.getIssueById("x")).toBeUndefined();
  const fresh = await requestedIssue(
    tab.nerve,
    () => tab.app.issue.projectIssues.fetchIssues("ws", "A", { limit: 10 }),
    ["GET", "/api/v0/projects/A/issues"]
  );
  fresh.call.answer(json(200, issuePageOf([{ ...issueOf("x"), name: "fresh", updated_at: version(2) }])));
  await fresh.promise;
  expect.soft(tab.app.issue.issues.getIssueById("x")?.name).toBe("fresh");
  expect.soft(tab.app.issue.issues.getIssueDetailById("x")).toBeUndefined();
  expect.soft(tab.app.issue.projectIssues.getIssueIds()).toEqual(["x"]);
  expect.soft(tab.app.issue.projectIssues.total).toBe(1);
  expect.soft(tab.nerve.calls.filter((call) => call.method === "PATCH")).toHaveLength(1);
});

it("an old write cannot move a recovered list using unproved membership fields", async () => {
  accept(issueOf("x"));
  const old = await requestedIssue(
    tab.nerve,
    () =>
      tab.app.issue.writes.updateIssue("x", () => ({ name: "old-write" }), undefined, tab.app.issue.scope("ws", "A")),
    ["PATCH", "/api/v0/issues/x"]
  );
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, []);
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [tab.project]);
  const fresh = await requestedIssue(
    tab.nerve,
    () => tab.app.issue.projectIssues.fetchIssues("ws", "A", { limit: 10 }),
    ["GET", "/api/v0/projects/A/issues"]
  );
  fresh.call.answer(json(200, issuePageOf([{ ...issueOf("x"), name: "fresh", updated_at: version(2) }])));
  await fresh.promise;
  old.call.answer(json(200, { ...issueDetailOf("x"), updated_at: version(3), archived_at: "2026-10-29T00:00:00Z" }));
  await old.promise;
  expect.soft(tab.app.issue.issues.getIssueById("x")?.name).toBe("fresh");
  expect.soft(tab.app.issue.projectIssues.getIssueIds()).toEqual(["x"]);
  expect.soft(tab.app.issue.projectIssues.total).toBe(1);
});

it.each([false, true])("rechecks write permission after waiting for list directories (reject=%s)", async (reject) => {
  const first = await requestedIssue(
    tab.nerve,
    () => tab.app.issue.projectIssues.fetchIssues("ws", "A", { limit: 10 }),
    ["GET", "/api/v0/projects/A/issues"]
  );
  first.call.answer(json(200, issuePageOf([issueOf("x")])));
  await first.promise;
  const old = await requestedIssue(
    tab.nerve,
    () =>
      tab.app.issue.writes.updateIssue("x", () => ({ name: "old-write" }), undefined, tab.app.issue.scope("ws", "A")),
    ["PATCH", "/api/v0/issues/x"]
  );
  let release!: () => void;
  const waiting = new Promise<void>((resolve, fail) => {
    release = () => (reject ? fail(new Error("directory refused")) : resolve());
  });
  const prepare = vi
    .spyOn(tab.app.issue.projectIssues.currentList!, "prepareCatalog")
    .mockImplementationOnce(() => waiting);
  old.call.answer(json(200, { ...issueDetailOf("x"), archived_at: "2026-10-29T00:00:00Z", updated_at: version(3) }));
  await until(() => prepare.mock.calls.length > 0, "write waiting for directory");
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, []);
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [tab.project]);
  const fresh = await requestedIssue(
    tab.nerve,
    () => tab.app.issue.projectIssues.fetchIssues("ws", "A", { limit: 10 }),
    ["GET", "/api/v0/projects/A/issues"]
  );
  fresh.call.answer(json(200, issuePageOf([{ ...issueOf("x"), name: "fresh", updated_at: version(2) }])));
  await fresh.promise;
  release();
  await old.promise;
  expect.soft(tab.app.issue.issues.getIssueById("x")?.name).toBe("fresh");
  expect.soft(tab.app.issue.projectIssues.getIssueIds()).toEqual(["x"]);
  expect.soft(tab.app.issue.projectIssues.total).toBe(1);
  expect.soft(tab.app.issue.projectIssues.currentList!.error).toBeUndefined();
});
