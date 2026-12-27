/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// A change of the labels, the assignees or the modules of a work item names what is added and what is taken out, and
// nerve makes the set of it: two people who each add one both keep theirs, as do two quick presses of one.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { IssueDetail } from "@nerve/api-client";
import type { IssueChange, SetChange } from "@nerve/types";
import { json, problem } from "@/lib/auth/fake-nerve";
import { track, until } from "@/lib/auth/fake-time";
import { inTurn } from "@/store/fake-queue";
import { issueDetailOf, issueStoreTab } from "./fake-issues";
import { acme, detailOf, holdDetail, writesTab } from "./intake/fake-intake";
vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: {}, publicClient: {} }));
vi.mock("@/hooks/store/store-context", () => ({ rootStore: {} }));

const SETS = [
  ["labels", "label"],
  ["assignees", "assignee"],
  ["modules", "module"],
] as const;
/** The n-th version of a work item, as nerve stamps it. */
const version = (n: number) => `2026-11-24T00:00:00.00000000${n}Z`;

describe.each(SETS)("a work item's %s", (field, name) => {
  let tab: Awaited<ReturnType<typeof issueStoreTab>>;
  const change = (set: SetChange): IssueChange => ({ [field]: set });
  const answerOf = (ids: string[], n: number): IssueDetail => ({
    ...issueDetailOf("x"),
    [`${name}_ids`]: ids,
    updated_at: version(n),
  });
  const now = () => tab.app.issue.issues.getIssueById("x")![`${name}_ids`];
  const waiting = () => [...tab.app.issue.sends.of("x")].toSorted();
  const nth = async (n: number) => {
    await until(() => tab.nerve.calls.length === n, `change ${n}`);
    return tab.nerve.calls[n - 1]!;
  };
  beforeEach(async () => {
    vi.useFakeTimers();
    tab = await issueStoreTab();
    // it has A, and Z, which the page does not know
    tab.app.issue.issues.acceptRead(answerOf(["A", "Z"], 1), tab.app.issue.captureRead());
    vi.spyOn(tab.app.issue.issueDetail, "refreshAfterChange").mockResolvedValue();
    tab.nerve.calls.length = 0;
  });
  afterEach(() => {
    tab.app.dispose();
    vi.useRealTimers();
  });
  const senders: [string, (set: SetChange) => Promise<unknown>][] = [
    ["a list's update", (set) => tab.app.issue.projectIssues.updateIssue("ws", "A", "x", change(set))],
    ["the detail's update", (set) => tab.app.issue.issueDetail.updateIssue("ws", "A", "x", change(set))],
  ];

  it.each(senders)("%s sends what is added and what is taken out, each in its turn, never the set", async (_, send) => {
    const changes = [send({ add: ["B"] }), send({ remove: ["A"], add: [] })].map(track);
    const first = await nth(1);
    expect([first.path, first.body]).toEqual(["/api/v0/issues/x", { [`add_${name}_ids`]: ["B"] }]);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(tab.nerve.calls, "the second waits for the first").toHaveLength(1);
    // another has added O meanwhile
    first.answer(json(200, answerOf(["A", "Z", "O", "B"], 2)));
    const second = await nth(2);
    expect(second.body).toEqual({ [`remove_${name}_ids`]: ["A"] });
    second.answer(json(200, answerOf(["Z", "O", "B"], 3)));
    await until(() => changes.every(({ settled }) => settled), "both");
    expect([changes.map(({ error }) => error), now()]).toEqual([
      [undefined, undefined],
      ["Z", "O", "B"],
    ]);
  });

  it.each(senders)("%s: one that nerve refuses leaves those after it as they are", async (_, send) => {
    const changes = [send({ add: ["B"] }), send({ add: ["O"] })].map(track);
    (await nth(1)).answer(problem(422, "validation_failed"));
    const second = await nth(2);
    expect(second.body).toEqual({ [`add_${name}_ids`]: ["O"] });
    second.answer(json(200, answerOf(["A", "Z", "O"], 2)));
    await until(() => changes.every(({ settled }) => settled), "both");
    expect([changes[0]!.error, changes[1]!.error, now()]).toEqual([
      expect.objectContaining({ status: 422 }),
      undefined,
      ["A", "Z", "O"],
    ]);
  });

  it.each(senders)("%s: what is on its way is told, each until it is over, whichever way", async (_, send) => {
    const changes = [send({ add: ["B"] }), send({ remove: ["A"] }), send({ add: ["B"] })].map(track);
    expect(waiting()).toEqual(["A", "B"]);
    (await nth(1)).answer(json(200, answerOf(["A", "Z", "B"], 2)));
    (await nth(2)).answer(problem(403, "forbidden"));
    await until(() => changes[1]!.settled, "the second");
    expect(waiting(), "the last is of it too").toEqual(["B"]);
    (await nth(3)).answer(json(200, answerOf(["A", "Z", "B"], 2)));
    await until(() => changes[2]!.settled, "the third");
    expect(waiting()).toEqual([]);
  });
});

describe("a work item of a project's intake", () => {
  let tab: Awaited<ReturnType<typeof writesTab>>;
  beforeEach(async () => {
    vi.useFakeTimers({ now: new Date("2026-11-24T09:00:00Z") });
    tab = await writesTab();
  });
  afterEach(() => {
    tab.app.dispose();
    vi.useRealTimers();
  });

  it("sends its labels' and assignees' changes by the intake's route, and none of its modules", async () => {
    holdDetail(tab, { assignee_ids: [], label_ids: [] });
    const update = (change: IssueChange) => tab.root.issueDetail.updateIssue(acme.slug, "p-web", "i-x", change);
    const both = track(update({ assignees: { add: ["u-bob"] }, labels: { remove: ["l-old"] } }));
    const answer = detailOf("x", { assignee_ids: ["u-bob"], updated_at: "2026-11-24T09:00:01Z" });
    await inTurn(tab.nerve, 0, ["PATCH", "/api/v0/intake-issues/i-x"], json(200, answer));
    expect(tab.nerve.calls[0]?.body).toEqual({ add_assignee_ids: ["u-bob"], remove_label_ids: ["l-old"] });
    await until(() => both.settled, "the change");
    expect([both.error, tab.root.issues.getIssueDetailById("i-x")?.assignee_ids]).toEqual([undefined, ["u-bob"]]);
    const joining = track(update({ modules: { add: ["m"] } }));
    await until(() => joining.settled, "the module's change");
    expect(joining.error).toMatchObject({ code: "issue.in_triage" });
  });
});
