/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// What the end of the page, or of the session, waits for: each change of the user's from his making it until nerve has
// answered it, its turn included, and nothing that is only read. Those of what hangs on a work item, one by one:
// issue-details/detail-mutations.test.ts; what leaving does with them: ../../components/issues/leaving-changes.test.tsx.
import { reaction } from "mobx";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { IssueIntake } from "@nerve/api-client";
import { json, noContent, problem } from "@/lib/auth/fake-nerve";
import { track, until } from "@/lib/auth/fake-time";
import { draftOf, issueDetailOf, issueStoreTab, requestedIssue } from "./fake-issues";
import { detailOf, holdDetail, intakeIssueOf, loadList, open, pageOf, writesTab } from "./intake/fake-intake";
vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: {}, publicClient: {} }));
vi.mock("@/lib/store-context", () => ({ rootStore: {} }));

const updated_at = "2026-10-31T00:00:00Z";
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

type Tab = Pick<Awaited<ReturnType<typeof issueStoreTab>>, "app" | "nerve">;
/** Whether there was a change that nerve had yet to answer, each time that has changed since. */
function watched({ app }: Tab) {
  const seen: boolean[] = [];
  reaction(
    () => app.issue.unanswered.saving,
    (saving) => seen.push(saving)
  );
  return seen;
}
/** Makes the change, which nerve answers so; whatever is read after that is left without an answer. */
async function made(tab: Tab, change: () => Promise<unknown>, answer: Response) {
  const { unanswered } = tab.app.issue;
  const at = tab.nerve.calls.length;
  const seen = watched(tab);
  const result = track(change());
  expect(unanswered.saving, "as it is made").toBe(true);
  await until(() => tab.nerve.calls.length > at || result.settled, "the request of the change");
  expect(seen, "until nerve has answered it").toEqual([true]);
  const call = tab.nerve.calls[at]!;
  call.answer(answer);
  await vi.advanceTimersByTimeAsync(1);
  expect(seen).toEqual([true, false]);
  const { settled, error } = result;
  return { request: [call.method, call.path], reads: tab.nerve.calls.slice(at + 1).length > 0, settled, error };
}
/** Done, but for what it reads after nerve's answer. */
const READING = { reads: true, settled: false, error: undefined };
/** What the comments of the work item are read again after each change of it for: they are held. */
async function withComments(tab: Tab, workspaceSlug: string, projectId: string, id: string) {
  const { comment } = tab.app.issue.issueDetail;
  const read = await requestedIssue(tab.nerve, () => comment.fetchComments(workspaceSlug, projectId, id), [
    "GET",
    `/api/v0/issues/${id}/comments`,
  ]);
  read.call.answer(json(200, { data: [], next_cursor: null }));
  await read.promise;
}

describe("the changes of a project's work items", () => {
  let tab: Awaited<ReturnType<typeof issueStoreTab>>;
  beforeEach(async () => {
    tab = await issueStoreTab();
    const { issue } = tab.app;
    for (const id of ["x", "y"]) issue.issues.acceptRead(issueDetailOf(id), issue.captureRead());
    await withComments(tab, "ws", "A", "x");
  });
  afterEach(() => tab.app.dispose());
  const scope = () => tab.app.issue.scope("ws", "A");
  const writes = () => tab.app.issue.writes;
  const patches = () => tab.nerve.calls.filter(({ method }) => method === "PATCH");

  /** nerve answers the changes sent, each once the one before is over. */
  const answered = async (answers: Response[]) => {
    for (const [at, answer] of answers.entries()) {
      // oxlint-disable-next-line no-await-in-loop -- each is sent once the one before is over
      await until(() => patches().length === at + 1, "the next change");
      patches()[at]!.answer(answer);
    }
    await vi.advanceTimersByTimeAsync(1);
  };

  it("are counted without a break from the first to the last, those that wait for their turn too", async () => {
    // its comments, read again after each
    tab.nerve.respond = (call) => call.method === "GET" && call.answer(json(200, { data: [], next_cursor: null }));
    const seen = watched(tab);
    const label = (id: string) =>
      writes().updateIssue("x", (held) => ({ label_ids: [...held.label_ids, id] }), undefined, scope());
    const changes = ["bug", "docs", "ui"].map((id) => track(label(id)));
    const with3 = [["bug"], ["bug", "docs"], ["bug", "docs", "ui"]];
    await answered(
      with3.map((label_ids, at) =>
        json(200, { ...issueDetailOf("x"), label_ids, updated_at: `2026-11-0${at + 1}T00:00:00Z` })
      )
    );
    expect(patches().map(({ body }) => body)).toEqual(with3.map((label_ids) => ({ label_ids })));
    expect([changes.map(({ settled, error }) => settled && error), seen]).toEqual([
      [undefined, undefined, undefined],
      [true, false],
    ]);
  });

  it("are counted without a break from the drop on, though a card waits until the one before is in its place", async () => {
    const seen = watched(tab);
    const drop = (id: string, sort_order: number) =>
      track(writes().updateIssue(id, () => ({ sort_order }), { group: "" }, scope()));
    const drops = [drop("y", 50), drop("y", 60)];
    await answered([problem(403, "forbidden"), json(200, { ...issueDetailOf("y"), sort_order: 60, updated_at })]);
    expect([drops.map(({ settled }) => settled), seen]).toEqual([
      [true, true],
      [true, false],
    ]);
  });

  it("are counted without a break until the last of one change of several is answered, one given twice too", async () => {
    // the comments of the first are read again after its change, without an answer: the last waits for that
    const seen = watched(tab);
    const change = track(writes().changeEach(["x", "y", "x"], { priority: "high" }, scope()));
    const high = (id: string) => json(200, { ...issueDetailOf(id), priority: "high", updated_at });
    await until(() => patches().length === 2, "the first two");
    patches()[1]!.answer(problem(503, "server_busy"));
    patches()[0]!.answer(high("x"));
    await vi.advanceTimersByTimeAsync(1);
    expect([patches().length, seen]).toEqual([2, [true]]);
    tab.nerve.calls.at(-1)!.answer(json(200, { data: [], next_cursor: null }));
    await until(() => patches().length === 3, "the last");
    expect(seen).toEqual([true]);
    patches()[2]!.answer(high("x"));
    await vi.advanceTimersByTimeAsync(1);
    expect([seen, change.settled]).toEqual([[true, false], false]);
  });

  it("are counted no more once nerve has refused them", async () => {
    const rename = () => writes().updateIssue("x", () => ({ name: "renamed" }), undefined, scope());
    const { error } = await made(tab, rename, problem(503, "server_busy"));
    expect(error).toMatchObject({ status: 503 });
  });

  it("are counted no more once it shows, in their turn, that they cannot be made", async () => {
    const seen = watched(tab);
    const change = track(writes().updateIssue("unknown", () => ({ name: "renamed" }), undefined, scope()));
    await until(() => change.settled, "the turn of the change");
    expect([change.error, tab.nerve.calls.length, seen]).toEqual([expect.any(Error), 1, [true, false]]);
  });

  it.each<[string, () => Promise<unknown>, Response, [string, string]]>([
    [
      "a new one, under another",
      () => writes().createIssue(scope(), { name: "new", parent_id: "x" }),
      json(201, { ...issueDetailOf("new"), parent_id: "x" }),
      ["POST", "/api/v0/projects/A/issues"],
    ],
    [
      "its archival",
      () => writes().archiveIssue("x", scope()),
      json(200, { ...issueDetailOf("x"), archived_at: updated_at, updated_at }),
      ["POST", "/api/v0/issues/x/archive"],
    ],
    [
      "the caller's subscription",
      () => tab.app.issue.issueDetail.subscription.subscribe("ws", "A", "x"),
      noContent(),
      ["POST", "/api/v0/issues/x/subscribe"],
    ],
  ])("%s", async (_what, change, answer, request) => {
    expect(await made(tab, change, answer)).toEqual({ request, ...READING });
  });

  describe("and of the caller's drafts", () => {
    const drafts = () => tab.app.issue.workspaceDraftIssues;
    const list = "/api/v0/workspaces/ws/drafts";
    const saved = () => json(200, { ...draftOf("d"), updated_at });
    beforeEach(async () => {
      const read = await requestedIssue(tab.nerve, () => drafts().fetchIssues("ws"), ["GET", list]);
      read.call.answer(json(200, { data: [draftOf("d")], next_cursor: null, total: 1 }));
      await read.promise;
    });
    it.each<[string, () => Promise<unknown>, Response, [string, string]]>([
      [
        "a new one",
        () => drafts().createIssue("ws", { project_id: "A", payload: { name: "new" } }),
        json(201, draftOf("new")),
        ["POST", list],
      ],
      ["its deletion", () => drafts().deleteIssue("ws", "d"), noContent(), ["DELETE", "/api/v0/drafts/d"]],
    ])("%s", async (_what, change, answer, request) => {
      expect(await made(tab, change, answer)).toEqual({ request, ...READING });
    });
    it("a property of one, after which nothing is read", async () => {
      const change = () => drafts().updateIssue("ws", "d", { project_id: "A", payload: { priority: "high" } });
      const { request, ...rest } = await made(tab, change, saved());
      expect(request).toEqual(["PATCH", "/api/v0/drafts/d"]);
      expect(rest).toEqual({ reads: false, settled: true, error: undefined });
    });
    it("its publication, without a break from its last save on", async () => {
      const seen = watched(tab);
      const publish = track(drafts().moveIssue("ws", "d", { project_id: "A", payload: { name: "mine" } }));
      await answered([saved()]);
      const publications = () => tab.nerve.to("/api/v0/drafts/d/publish");
      await until(() => publications().length === 1, "the publication");
      publications()[0]!.answer(json(201, issueDetailOf("new")));
      await until(() => tab.nerve.to(list).length === 2, "the drafts, read again");
      expect([publish.settled, seen]).toEqual([false, [true, false]]);
    });
  });
});

const triaged = (status: IssueIntake["status"]): IssueIntake => ({ status, snoozed_till: null, duplicate_to_id: null });
describe("the changes of what is in a project's intake", () => {
  let tab: Awaited<ReturnType<typeof writesTab>>;
  beforeEach(async () => {
    tab = await writesTab();
    holdDetail(tab);
    await loadList(tab.nerve, tab.store, "p-web", open, pageOf([intakeIssueOf("x")]));
    await withComments(tab, "acme", "p-web", "i-x");
    tab.nerve.calls.length = 0;
  });
  afterEach(() => tab.app.dispose());
  const intake = "/api/v0/intake-issues/i-x";
  it.each<[string, () => Promise<unknown>, Response, [string, string]]>([
    [
      "a property",
      () => tab.root.writes.updateIssue("i-x", () => ({ priority: "high" }), undefined, tab.scope),
      json(200, detailOf("x", { priority: "high", updated_at })),
      ["PATCH", intake],
    ],
    [
      "an acceptance",
      () => tab.root.writes.triageIntake("i-x", { status: "accepted" }, tab.scope),
      json(200, detailOf("x", { intake: triaged("accepted") })),
      ["POST", `${intake}/triage`],
    ],
    [
      "another triage",
      () => tab.root.writes.triageIntake("i-x", { status: "declined" }, tab.scope),
      json(200, detailOf("x", { intake: triaged("declined") })),
      ["POST", `${intake}/triage`],
    ],
    ["a deletion", () => tab.root.writes.deleteIntake("i-x", tab.scope), noContent(), ["DELETE", intake]],
  ])("%s", async (_what, change, answer, request) => {
    expect(await made(tab, change, answer)).toEqual({ request, ...READING });
  });
  it("a submission, which is over then: it waits for none of what is read after it", async () => {
    const submit = () => tab.store.submit(tab.scope, { name: "new" });
    const { request, ...rest } = await made(tab, submit, json(201, detailOf("new")));
    expect(request).toEqual(["POST", "/api/v0/projects/p-web/intake-issues"]);
    expect(rest).toEqual({ reads: true, settled: true, error: undefined });
  });
  it("a triage that nerve refuses, after which it is read again", async () => {
    const triage = () => tab.root.writes.triageIntake("i-x", { status: "declined" }, tab.scope);
    const { request, ...rest } = await made(tab, triage, problem(409, "issue.intake_closed"));
    expect(request).toEqual(["POST", `${intake}/triage`]);
    expect(rest).toEqual(READING);
  });
});
