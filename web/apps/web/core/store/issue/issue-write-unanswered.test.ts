// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// A change of a work item whose request brought no answer: nerve may have made it. The work item read again, once,
// says; the change is refused as not made only when it is not there.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { IssueDetail } from "@nerve/api-client";
import type { IssueChange } from "@nerve/types";
import { isUnanswered, NotMadeError, problemCode } from "@/lib/api-error";
import { json, problem, type Call } from "@/lib/auth/fake-nerve";
import { track, until } from "@/lib/auth/fake-time";
import { issueDetailOf, issueStoreTab } from "./fake-issues";
vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: {}, publicClient: {} }));
vi.mock("@/hooks/store/store-context", () => ({ rootStore: undefined }));

const version = (n: number) => `2026-10-28T00:00:00.00000000${n}Z`;
const BEFORE: Partial<IssueDetail> = {
  name: "Before",
  description_html: "<p>Before</p>",
  priority: "none",
  label_ids: ["l-old"],
};
const as = (fields: Partial<IssueDetail>, n: number): IssueDetail => ({
  ...issueDetailOf("x"),
  ...BEFORE,
  ...fields,
  updated_at: version(n),
});
let tab: Awaited<ReturnType<typeof issueStoreTab>>;
beforeEach(async () => {
  vi.useFakeTimers();
  tab = await issueStoreTab();
  tab.app.issue.issues.acceptRead(as({}, 1), tab.app.issue.captureRead());
  vi.spyOn(tab.app.issue.issueDetail, "refreshAfterChange").mockResolvedValue();
  tab.nerve.calls.length = 0;
});
afterEach(() => {
  tab.app.dispose();
  vi.useRealTimers();
});
const issue = () => tab.app.issue.issues.getIssueDetailById("x");
const sent = () => tab.nerve.calls.map(({ method }) => method);
const nth = async (n: number): Promise<Call> => {
  await until(() => tab.nerve.calls.length >= n, `request ${n}`);
  return tab.nerve.calls[n - 1]!;
};
const change = (made: IssueChange) =>
  track(tab.app.issue.writes.updateIssue("x", () => made, undefined, tab.app.issue.scope("ws", "A")));
const silences: [string, (call: Call) => void][] = [
  ["the network gives none", (call) => call.fail()],
  ["a proxy answers in its place", (call) => call.answer(new Response("Gateway timeout", { status: 504 }))],
  ["nerve got none from its database", (call) => call.answer(problem(503, "outcome_unknown"))],
];

it.each(silences)("a change of no answer, as %s, is made if the work item read again has it", async (_how, silence) => {
  const saving = change({ name: " Mine " });
  silence(await nth(1));
  (await nth(2)).answer(json(200, as({ name: "Mine", priority: "high" }, 3)));
  await until(() => saving.settled, "the change");
  expect([saving.error, sent()]).toEqual([undefined, ["PATCH", "GET"]]);
  expect(issue()).toMatchObject({ name: "Mine", priority: "high" });
});

it("it is not made if the work item has it not, which is then as it was read", async () => {
  const saving = change({ name: "Mine" });
  (await nth(1)).fail();
  (await nth(2)).answer(json(200, as({ priority: "high" }, 2)));
  await until(() => saving.settled, "the change");
  expect(saving.error).toBeInstanceOf(NotMadeError);
  expect([isUnanswered(saving.error), sent()]).toEqual([false, ["PATCH", "GET"]]);
  expect(issue()).toMatchObject({ name: "Before", priority: "high" });
});

it("nobody knows if that read brings none either: it is asked once, and the work item stays shown", async () => {
  const saving = change({ name: "Mine" });
  (await nth(1)).fail();
  (await nth(2)).fail();
  await until(() => saving.settled, "the change");
  expect([isUnanswered(saving.error), sent()]).toEqual([true, ["PATCH", "GET"]]);
  expect(issue()).toMatchObject({ name: "Before" });
});

it.each([
  ["it is gone, or not the user's to see any more", 404, "issue.not_found", false],
  ["the user may not read it any more", 403, "forbidden", false],
  ["they have asked too often", 429, "rate_limited", true],
])("when nerve answers that read that %s, that is what is said", async (_what, status, code, unknown) => {
  const saving = change({ name: "Mine" });
  (await nth(1)).fail();
  (await nth(2)).answer(problem(status, code));
  await until(() => saving.settled, "the change");
  expect([isUnanswered(saving.error), problemCode(saving.error)]).toEqual(unknown ? [true, undefined] : [false, code]);
  expect(issue(), "what the user sees and has written stays").toMatchObject({ name: "Before" });
});

it("one that nerve refuses is refused, and nothing is read again", async () => {
  const saving = change({ name: "Mine" });
  (await nth(1)).answer(problem(409, "issue.archived"));
  await until(() => saving.settled, "the change");
  await vi.advanceTimersByTimeAsync(100);
  expect([saving.error, sent()]).toEqual([expect.objectContaining({ status: 409 }), ["PATCH"]]);
});

it("the change after it waits for what the read says, and the user's changes count as unanswered until then", async () => {
  const first = change({ name: "Mine" });
  const second = change({ priority: "low" });
  (await nth(1)).fail();
  const read = await nth(2);
  await vi.advanceTimersByTimeAsync(100);
  expect([sent(), first.settled]).toEqual([["PATCH", "GET"], false]);
  read.answer(json(200, as({ name: "Mine" }, 2)));
  (await nth(3)).answer(json(200, as({ name: "Mine", priority: "low" }, 3)));
  await until(() => second.settled, "both changes");
  expect([first.error, second.error, sent()]).toEqual([undefined, undefined, ["PATCH", "GET", "PATCH"]]);
});

it.each<[string, IssueChange, Partial<IssueDetail>, boolean]>([
  [
    "a text in nerve's own writing",
    { description_html: "<p>Mine</p>" },
    { description_html: '<p class="x">Mine</p>' },
    true,
  ],
  ["another's text", { description_html: "<p>Mine</p>" }, { description_html: "<p>Theirs</p>" }, false],
  ["no mark on the same words", { description_html: "<p><b>Before</b></p>" }, {}, false],
  ["a label added beside another's", { labels: { add: ["a"] } }, { label_ids: ["l-old", "theirs", "a"] }, true],
  ["no label added", { labels: { add: ["a"] } }, { label_ids: ["l-old", "theirs"] }, false],
  ["no label taken off", { labels: { remove: ["l-old"] } }, {}, false],
  ["the assignee, no module", { assignees: { add: ["u"] }, modules: { add: ["m"] } }, { assignee_ids: ["u"] }, false],
  ["a field cleared", { target_date: null }, { target_date: null }, true],
  [
    "one field of the two",
    { priority: "low", target_date: "2026-12-01" },
    { priority: "low", target_date: null },
    false,
  ],
])("read again with %s", async (_what, body, read, made) => {
  const saving = change(body);
  (await nth(1)).fail();
  (await nth(2)).answer(json(200, as(read, 2)));
  await until(() => saving.settled, "the change");
  expect(saving.error === undefined).toBe(made);
});
