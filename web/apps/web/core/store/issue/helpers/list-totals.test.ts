/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// What a page says of how many work items its list, a board's columns and its lanes hold, after nerve gave some of its
// groups again by themselves, or their next pages. nerve's list is FakeIssueLists, whose answers follow from the work
// items it holds.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Issue } from "@nerve/api-client";
import type { ProjectIssueQuery } from "@/lib/issue-list/queries";
import { json } from "@/lib/auth/fake-nerve";
import { track, until } from "@/lib/auth/fake-time";
import { FakeIssueLists } from "../fake-issue-lists";
import { issueDetailOf, listIssue, requestedIssue } from "../fake-issues";
import { changedElsewhere, issueStoreTab, wholeView } from "../fake-issue-tab";

let tab: Awaited<ReturnType<typeof issueStoreTab>>;
let nerve: FakeIssueLists;
beforeEach(async () => {
  vi.useFakeTimers();
  tab = await issueStoreTab();
  tab.nerve.respond = (call) => {
    if (call.path === "/api/v0/projects/A/issues") nerve.answer(call);
  };
});
afterEach(() => {
  tab.app.dispose();
});

const A = { state_id: "A", priority: "high" } as const;
/** The work items the page shows of A. */
const rowsOf = (issues: Awaited<ReturnType<typeof page>>) => issues.currentList!.group("A")?.rows.map(({ id }) => id);
/** The project's page, its list read by the query. */
async function page(query: ProjectIssueQuery, limit = 10) {
  const { projectIssues } = tab.app.issue;
  await projectIssues.fetchIssues("ws", "A", { limit, query: { order_by: "sort_order", ...query } });
  return projectIssues;
}
/** The page of the one work item, a, whose group is read again by itself as a has moved in it, and brings b too. */
async function another(query: ProjectIssueQuery) {
  nerve = new FakeIssueLists([listIssue("a", 10, A)]);
  const issues = await page(query);
  const moved = listIssue("a", 11, { ...A, updated_at: "2026-10-28T12:00:00Z" });
  nerve.set(moved);
  nerve.set(listIssue("b", 20, A));
  changedElsewhere(tab, moved);
  await wholeView(issues.currentList!).refreshStale();
  return issues;
}
/** How many work items the page says it has, and its groups A and B. */
const groups = (issues: Awaited<ReturnType<typeof page>>) => [
  issues.total,
  issues.getGroupIssueCount("A"),
  issues.getGroupIssueCount("B"),
];
async function archived(id: string) {
  const { writes } = tab.app.issue;
  const sent = await requestedIssue(tab.nerve, () => writes.archiveIssue(id, tab.app.issue.scope("ws", "A")), [
    "POST",
    `/api/v0/issues/${id}/archive`,
  ]);
  const at = "2026-10-29T00:00:00Z";
  sent.call.answer(json(200, { ...issueDetailOf(id), ...listIssue(id, 10, A), archived_at: at, updated_at: at }));
  await sent.promise;
}

it("a list still has the work item its group was read again with, once the one it had before is archived", async () => {
  const issues = await another({ group_by: "state_id" });
  expect([issues.total, issues.pageTotal("ws", "A"), issues.getGroupIssueCount("A")]).toEqual([2, 2, 2]);
  await archived("a");
  expect([issues.total, issues.pageTotal("ws", "A"), issues.getGroupIssueCount("A")]).toEqual([1, 1, 1]);
});

it("a board's column and lane count the cell that was read again", async () => {
  const issues = await another({ group_by: "state_id", sub_group_by: "priority" });
  const counts = () => [
    issues.total,
    issues.getGroupIssueCount("A"),
    issues.getGroupIssueCount("A", "high"),
    issues.getGroupIssueCount(undefined, "high", true),
  ];
  expect(counts()).toEqual([2, 2, 2, 2]);
  await archived("a");
  expect(counts()).toEqual([1, 1, 1, 1]);
});

describe("once the user has read on to the end", () => {
  /** The page, two of the four work items of A a page, read on to the last of them. */
  async function toItsEnd(query: ProjectIssueQuery, ...part: string[]) {
    nerve = new FakeIssueLists([
      ...["a1", "a2", "a3", "a4"].map((one, n) => listIssue(one, n * 10, A)),
      listIssue("b1", 0, { ...A, state_id: "B" }),
    ]);
    const issues = await page(query, 2);
    await issues.fetchNextIssues("ws", "A", ...part);
    return issues;
  }
  /** The user has the work item moved to B. */
  async function toB(id: string) {
    const { writes } = tab.app.issue;
    const sent = await requestedIssue(
      tab.nerve,
      () => writes.updateIssue(id, () => ({ state_id: "B" }), undefined, tab.app.issue.scope("ws", "A")),
      ["PATCH", `/api/v0/issues/${id}`]
    );
    const now = listIssue(id, 50, { ...A, state_id: "B", updated_at: "2026-10-29T00:00:00Z" });
    sent.call.answer(json(200, { ...issueDetailOf(id), ...now }));
    await sent.promise;
  }

  const pages = [
    ["first", "a1"],
    ["last", "a4"],
  ] as const;

  it.each(pages)("a work item of a group's %s page is counted out of it, moved to another", async (_, id) => {
    const issues = await toItsEnd({ group_by: "state_id" }, "A");
    expect(groups(issues)).toEqual([5, 4, 1]);
    await toB(id);
    expect(groups(issues)).toEqual([5, 3, 2]);
    expect(wholeView(issues.currentList!).due()).toEqual([]);
  });

  /** The user has opened the work item by a link: nerve gives it as it is by now. */
  const opened = (issue: Issue) =>
    tab.app.issue.issues.acceptRead({ ...issueDetailOf(issue.id), ...issue }, tab.app.issue.captureRead());

  it.each([
    ["last", 40],
    ["first", 5],
  ])(
    "one that came since, where the %s page is, was not counted with the group: it is in the other alone",
    async (_, sort) => {
      const issues = await toItsEnd({ group_by: "state_id" }, "A");
      opened(listIssue("a5", sort, A));
      await toB("a5");
      expect(groups(issues)).toEqual([6, 4, 2]);
    }
  );

  it("one of the first page that somebody else has put last since is counted out of its group, moved to another", async () => {
    const issues = await toItsEnd({ group_by: "state_id" }, "A");
    opened(listIssue("a1", 60, { ...A, updated_at: "2026-10-28T12:00:00Z" }));
    await toB("a1");
    expect(groups(issues)).toEqual([5, 3, 2]);
  });

  it.each(pages)("one of the %s page of a board's cell is counted out of its column and lane too", async (_, id) => {
    const issues = await toItsEnd({ group_by: "state_id", sub_group_by: "priority" }, "A", "high");
    const counts = () => [
      issues.total,
      issues.getGroupIssueCount("A"),
      issues.getGroupIssueCount("A", "high"),
      issues.getGroupIssueCount("B", "high"),
      issues.getGroupIssueCount(undefined, "high", true),
    ];
    expect(counts()).toEqual([5, 4, 4, 1, 5]);
    await toB(id);
    expect(counts()).toEqual([5, 3, 3, 2, 5]);
  });

  /**
   * The page as toItsEnd has it, but its last page comes while a change of the first page's last row, a2, is out: nerve
   * has made it by then. Has the change answered, and gives the page.
   */
  async function overtaken(
    query: ProjectIssueQuery,
    change: () => Promise<unknown>,
    answer: Partial<Issue>,
    part = ""
  ) {
    nerve = new FakeIssueLists(["a1", "a2", "a3", "a4"].map((one, n) => listIssue(one, n * 10, A)));
    const issues = await page(query, 2);
    const changed = track(change());
    await until(() => tab.nerve.calls.some(({ method }) => method !== "GET"), "the change");
    const now = listIssue("a2", 10, { ...A, updated_at: "2026-10-29T00:00:00Z", ...answer });
    nerve.set(now);
    await issues.fetchNextIssues("ws", "A", part);
    tab.nerve.calls.find(({ method }) => method !== "GET")!.answer(json(200, { ...issueDetailOf("a2"), ...now }));
    await until(() => changed.settled, "nerve's answer to it");
    expect(changed.error).toBeUndefined();
    return issues;
  }
  const scope = () => tab.app.issue.scope("ws", "A");

  it("one that nerve had counted out already is not counted out again, moved once more", async () => {
    const { writes } = tab.app.issue;
    const issues = await overtaken(
      { group_by: "state_id" },
      () => writes.updateIssue("a2", () => ({ state_id: "B" }), undefined, scope()),
      { state_id: "B" },
      "A"
    );
    expect(issues.getGroupIssueCount("A")).toBe(3);
    const again = await requestedIssue(
      tab.nerve,
      () => writes.updateIssue("a2", () => ({ state_id: "C" }), undefined, scope()),
      ["PATCH", "/api/v0/issues/a2"]
    );
    const now = listIssue("a2", 10, { ...A, state_id: "C", updated_at: "2026-10-30T00:00:00Z" });
    again.call.answer(json(200, { ...issueDetailOf("a2"), ...now }));
    await again.promise;
    expect(issues.getGroupIssueCount("A")).toBe(3);
  });

  it.each([
    ["from before that is not counted out: nerve had not counted it", "before", 3],
    ["from after that is counted by the group's next read alone", "after", 4],
  ])(
    "one moved into the group while its last page is out, and on once that is in, the page %s",
    async (_, when, says) => {
      nerve = new FakeIssueLists([
        ...["a1", "a2", "a3"].map((one, n) => listIssue(one, n * 10, A)),
        listIssue("b1", 0, { ...A, state_id: "B" }),
      ]);
      const issues = await page({ group_by: "state_id" }, 2);
      tab.nerve.respond = undefined;
      const next = await requestedIssue(tab.nerve, () => issues.fetchNextIssues("ws", "A", "A"), [
        "GET",
        "/api/v0/projects/A/issues",
      ]);
      const before = json(200, nerve.page(next.call.query));
      const { writes } = tab.app.issue;
      const moved = async (state_id: string, updated_at: string) => {
        const sent = await requestedIssue(
          tab.nerve,
          () => writes.updateIssue("b1", () => ({ state_id }), undefined, scope()),
          ["PATCH", "/api/v0/issues/b1"]
        );
        const now = listIssue("b1", 5, { ...A, state_id, updated_at });
        nerve.set(now);
        sent.call.answer(json(200, { ...issueDetailOf("b1"), ...now }));
        await sent.promise;
      };
      await moved("A", "2026-10-29T00:00:00Z");
      next.call.answer(when === "before" ? before : json(200, nerve.page(next.call.query)));
      await next.promise;
      expect([rowsOf(issues), wholeView(issues.currentList!).due()]).toEqual([
        ["a1", "b1", "a2", "a3"],
        [{ group: "A" }],
      ]);
      await moved("C", "2026-10-30T00:00:00Z");
      expect([rowsOf(issues), groups(issues)[1]]).toEqual([["a1", "a2", "a3"], says]);
      // nerve's own count settles it
      tab.nerve.respond = (call) => nerve.answer(call);
      await wholeView(issues.currentList!).refreshStale();
      expect(groups(issues)[1]).toBe(3);
    }
  );

  it("one that nerve had counted out of a list without groups is not counted out again as the user hears of it", async () => {
    const issues = await overtaken({}, () => tab.app.issue.writes.archiveIssue("a2", scope()), {
      archived_at: "2026-10-29T00:00:00Z",
    });
    expect(issues.total).toBe(3);
    expect(issues.getIssueIds()).toEqual(["a1", "a3", "a4"]);
  });

  it.each([
    ["a group", { group_by: "state_id" }, "A"],
    ["a list without groups", {}, ""],
  ] as const)(
    "the late answer to a change of %s's first page, undone by somebody else since, says nothing",
    async (_, query, part) => {
      nerve = new FakeIssueLists(["a1", "a2", "a3", "a4"].map((one, n) => listIssue(one, n * 10, A)));
      const issues = await page(query, 2);
      const sent = track(tab.app.issue.writes.archiveIssue("a2", scope()));
      await until(() => tab.nerve.calls.some(({ method }) => method === "POST"), "the change");
      nerve.set(listIssue("a2", 10, { ...A, updated_at: "2026-10-30T00:00:00Z" }));
      await issues.currentList!.fetchFirst();
      await issues.fetchNextIssues("ws", "A", part);
      const at = "2026-10-29T00:00:00Z";
      tab.nerve.calls
        .find(({ method }) => method === "POST")!
        .answer(json(200, { ...issueDetailOf("a2"), ...listIssue("a2", 10, A), archived_at: at, updated_at: at }));
      await until(() => sent.settled, "nerve's answer to it");
      expect(sent.error).toBeUndefined();
      expect(issues.currentList!.group(part)?.rows.map(({ id }) => id)).toEqual(["a1", "a2", "a3", "a4"]);
      expect([issues.total, wholeView(issues.currentList!).due()]).toEqual([4, []]);
    }
  );

  it.each(pages)("one of the %s page of a list without groups is counted out of it, archived", async (_, id) => {
    const issues = await toItsEnd({ state_id: ["A"] });
    expect([issues.total, issues.pageTotal("ws", "A")]).toEqual([4, 4]);
    await archived(id);
    expect([issues.total, issues.pageTotal("ws", "A")]).toEqual([3, 3]);
    expect(issues.getIssueIds()).toHaveLength(3);
  });
});

describe("a work item moved more than once while its list is read again", () => {
  const STATES = ["Todo", "Doing", "Done"];
  /** The board, x and so many others in Todo and one in each of the rest, read again: nerve's answer is yet to come. */
  async function readAgain(others: number) {
    nerve = new FakeIssueLists([
      ...["x", "t1", "t2"].slice(0, others + 1).map((id, n) => listIssue(id, n * 10, { state_id: "Todo" })),
      listIssue("d", 0, { state_id: "Doing" }),
      listIssue("e", 0, { state_id: "Done" }),
    ]);
    const issues = await page({ group_by: "state_id" });
    tab.nerve.respond = undefined;
    const again = await requestedIssue(tab.nerve, () => issues.currentList!.fetchFirst(), [
      "GET",
      "/api/v0/projects/A/issues",
    ]);
    return { issues, again };
  }
  /** The user has moved x to the state, by his n-th change of it. */
  async function movedTo(state_id: string, n: number) {
    const { writes } = tab.app.issue;
    const sent = await requestedIssue(
      tab.nerve,
      () => writes.updateIssue("x", () => ({ state_id }), undefined, tab.app.issue.scope("ws", "A")),
      ["PATCH", "/api/v0/issues/x"]
    );
    const now = listIssue("x", 0, { state_id, updated_at: `2026-10-29T00:00:0${n}Z` });
    nerve.set(now);
    sent.call.answer(json(200, { ...issueDetailOf("x"), ...now }));
    await sent.promise;
  }
  const says = (issues: Awaited<ReturnType<typeof page>>) => ({
    counts: STATES.map((state) => issues.getGroupIssueCount(state)),
    with_x: STATES.filter((state) => issues.currentList!.group(state)?.rows.some(({ id }) => id === "x")),
    due: wholeView(issues.currentList!).due(),
  });

  it.each([
    ["the only one of its group, twice", 0, ["Doing", "Done"], [0, 1, 2]],
    ["one of three, twice", 2, ["Doing", "Done"], [2, 1, 2]],
    ["one of three, there and back", 2, ["Doing", "Todo"], [3, 1, 1]],
    ["one of three, three times, back to where it was", 2, ["Doing", "Done", "Todo"], [3, 1, 1]],
  ])("%s, is counted where it is, the answer from before the first move", async (_, others, moves, counts) => {
    const { issues, again } = await readAgain(others);
    const before = json(200, nerve.page(again.call.query));
    for (const [n, state] of moves.entries()) {
      // oxlint-disable-next-line no-await-in-loop -- Each move is sent once nerve has made the one before it.
      await movedTo(state, n + 1);
      expect(says(issues).with_x, "at once").toEqual([state]);
    }
    again.call.answer(before);
    await again.promise;
    expect(says(issues)).toEqual({ counts, with_x: moves.slice(-1), due: [] });
  });

  it("is counted where it is, the answer from between its moves", async () => {
    const { issues, again } = await readAgain(2);
    await movedTo("Doing", 1);
    const between = json(200, nerve.page(again.call.query));
    await movedTo("Done", 2);
    await movedTo("Todo", 3);
    again.call.answer(between);
    await again.promise;
    expect(says(issues)).toEqual({ counts: [3, 1, 1], with_x: ["Todo"], due: [] });
  });
});

/** How many work items the page says it has, and its groups L and M. */
const flat = (issues: Awaited<ReturnType<typeof page>>) => () => [
  issues.total,
  issues.getGroupIssueCount("L"),
  issues.getGroupIssueCount("M"),
];
/** Asks for the next pages of both at once. */
const both = (issues: Awaited<ReturnType<typeof page>>) => () =>
  Promise.all(["L", "M"].map((key) => issues.fetchNextIssues("ws", "A", key)));
describe.each([
  ["label_id", "label_ids"],
  ["assignee_id", "assignee_ids"],
  ["module_id", "module_ids"],
] as const)("a list by %s, of which a work item may have several", (field, ids) => {
  const at = { updated_at: "2026-10-28T12:00:00Z" };
  /** A work item of the groups. */
  const of = (id: string, sort: number, keys: string[], more: Partial<Issue> = {}) =>
    listIssue(id, sort, { ...A, [ids]: keys, ...more });
  /** What the page says it has, once nothing of what it shows is to be read again. */
  async function settled(issues: Awaited<ReturnType<typeof page>>, counts: () => unknown) {
    const view = wholeView(issues.currentList!);
    // oxlint-disable-next-line no-await-in-loop -- A read may find that more is to be read.
    for (let reads = 0; view.due().length && reads < 5; ++reads) await view.refreshStale();
    expect(view.due()).toEqual([]);
    return counts();
  }
  it("has as many as nerve once one of its groups turns out to have one more", async () => {
    nerve = new FakeIssueLists([of("a", 10, ["L"]), of("b", 20, ["M"])]);
    const issues = await page({ group_by: field });
    expect(flat(issues)()).toEqual([2, 1, 1]);
    const moved = of("a", 11, ["L"], at);
    nerve.set(moved);
    nerve.set(of("c", 30, ["L"]));
    changedElsewhere(tab, moved);
    expect(await settled(issues, flat(issues))).toEqual([3, 2, 1]);
  });

  it("has as many as nerve once a group's next page counts one more", async () => {
    nerve = new FakeIssueLists([of("a", 10, ["L"]), of("b", 20, ["L"]), of("c", 30, ["L"]), of("d", 10, ["M"])]);
    const issues = await page({ group_by: field }, 2);
    expect(flat(issues)()).toEqual([4, 3, 1]);
    nerve.set(of("e", 40, ["L"]));
    await issues.fetchNextIssues("ws", "A", "L");
    expect(await settled(issues, flat(issues))).toEqual([5, 4, 1]);
  });

  /** nerve's list of a to d in L, d in the groups given, and of m in M. */
  const inL = (d: string[]) =>
    new FakeIssueLists([...["a", "b", "c"].map((id, n) => of(id, 10 * n, ["L"])), of("d", 30, d), of("m", 0, ["M"])]);
  /** Someone else has a new work item come to L, and d in the groups given from now on. */
  function swapped(d: string[], changes: Partial<Issue> = {}) {
    nerve.set(of("d", 30, d, { ...at, ...changes }));
    nerve.set(of("e", 40, ["L"]));
  }
  it.each([
    { d: "stayed in M", was: ["L", "M"], is: ["M"], counts: [6, 4, 2], reads: 1 },
    // more than its groups say: what M has gained is known once all is read again, L down to where it was
    { d: "gone to M", was: ["L"], is: ["M"], counts: [6, 4, 2], reads: 3 },
    { d: "been archived", was: ["L"], is: ["L"], changes: { archived_at: at.updated_at }, counts: [5, 4, 1], reads: 1 },
    { d: "stayed in L", was: ["L"], is: ["L"], counts: [6, 5, 1], reads: 1 },
  ])("has as many as nerve once one has come to L by its next page, and d has $d", async (one) => {
    nerve = inL(one.was);
    const issues = await page({ group_by: field }, 2);
    const before = tab.nerve.calls.length;
    swapped(one.is, one.changes);
    await issues.fetchNextIssues("ws", "A", "L");
    expect(await settled(issues, flat(issues))).toEqual(one.counts);
    expect(tab.nerve.calls.length - before).toBe(one.reads);
  });

  describe("the pages of two of its groups out at once", () => {
    /** The page of L and M, four in each and one of them in both, two a page: nerve counts at once, and answers later. */
    async function outAtOnce() {
      nerve = new FakeIssueLists([
        ...["a", "b", "c"].map((id, n) => of(id, 10 * n, ["L"])),
        ...["m", "n", "o"].map((id, n) => of(id, 10 * n, ["M"])),
        of("s", 5, ["L", "M"]),
      ]);
      const issues = await page({ group_by: field }, 2);
      expect(flat(issues)()).toEqual([7, 4, 4]);
      const before = tab.nerve.calls.length;
      return { issues, reads: () => tab.nerve.calls.length - before };
    }
    /** The next pages out, once asked for: that of L, then that of M. */
    async function nextPages(ask: () => Promise<unknown>) {
      const from = tab.nerve.calls.length;
      const respond = tab.nerve.respond;
      const out = () => tab.nerve.calls.slice(from).filter(({ query }) => query.cursor);
      tab.nerve.respond = (call) => call.query.cursor || respond!(call);
      const asked = track(ask());
      await until(() => out().length === 2, "the next page of each");
      tab.nerve.respond = respond;
      expect(out().map(({ query }) => query.group_key)).toEqual(["L", "M"]);
      return { asked, pages: out() };
    }
    /** nerve counts for the page of M; someone else changes a work item; it counts for that of L; and both come. */
    async function crossed({ asked, pages }: Awaited<ReturnType<typeof nextPages>>, changed: Issue, last: "L" | "M") {
      const [ofL, ofM] = pages;
      const older = json(200, nerve.page(ofM!.query));
      nerve.set(changed);
      const newer = json(200, nerve.page(ofL!.query));
      const answers = [() => ofL!.answer(newer), () => ofM!.answer(older)];
      for (const answer of last === "M" ? answers : answers.toReversed()) {
        answer();
        // oxlint-disable-next-line no-await-in-loop -- One is in before the other is answered.
        await vi.advanceTimersByTimeAsync(0);
      }
      await until(() => asked.settled, "both in");
      expect(asked.error).toBeUndefined();
    }
    const [come, gone] = [of("z", 99, ["N"], at), of("s", 5, ["L", "M"], { ...at, archived_at: at.updated_at })];

    it.each([
      ["one more", "M", come, [8, 4, 4]],
      ["one more", "L", come, [8, 4, 4]],
      ["one less", "M", gone, [6, 3, 3]],
      ["one less", "L", gone, [6, 3, 3]],
    ] as const)(
      "has as many as nerve once there is %s between its counts for them, the page of %s in last",
      async (_, last, changed, counts) => {
        const { issues } = await outAtOnce();
        await crossed(await nextPages(both(issues)), changed, last);
        expect(await settled(issues, flat(issues))).toEqual(counts);
      }
    );

    it("has as many as nerve once they were read so with the whole list again", async () => {
      const { issues } = await outAtOnce();
      await both(issues)();
      await crossed(await nextPages(() => issues.currentList!.fetchFirst()), come, "M");
      expect(await settled(issues, flat(issues))).toEqual([8, 4, 4]);
    });

    it("reads no more than them where nobody has changed anything, whichever is in first", async () => {
      const { issues, reads } = await outAtOnce();
      const { asked, pages } = await nextPages(both(issues));
      for (const call of pages.toReversed()) nerve.answer(call);
      await until(() => asked.settled, "both in");
      expect([await settled(issues, flat(issues)), reads()]).toEqual([[7, 4, 4], 2]);
    });
  });

  it("a board's lane and column of a cell that one has come to and one left by its next page have as many too", async () => {
    nerve = inL(["L", "M"]);
    const lanes = await page({ group_by: field, sub_group_by: "priority" }, 2);
    swapped(["M"]);
    await lanes.fetchNextIssues("ws", "A", "L", "high");
    expect(
      await settled(lanes, () => [lanes.total, lanes.getGroupIssueCount(undefined, "high", true)]),
      "the lane across its columns"
    ).toEqual([6, 6]);
    nerve = inL(["L", "M"]);
    const columns = await page({ group_by: "state_id", sub_group_by: field }, 2);
    swapped(["M"]);
    await columns.fetchNextIssues("ws", "A", "A", "L");
    expect(
      await settled(columns, () => [columns.total, columns.getGroupIssueCount("A")]),
      "the column across its lanes"
    ).toEqual([6, 6]);
  });

  it("a board's column, lane and list have as many as nerve by the next page of a cell that one has come to, and no more is read", async () => {
    /** What the page says of the list, and of the column and the lane of the cell, by its next page; and the reads. */
    async function byNextPage(query: ProjectIssueQuery, column: string, lane: string) {
      nerve = inL(["L"]);
      const issues = await page(query, 2);
      nerve.set(of("e", 40, ["L"]));
      const before = tab.nerve.calls.length;
      await issues.fetchNextIssues("ws", "A", column, lane);
      const counts = await settled(issues, () => [
        issues.total,
        issues.getGroupIssueCount(column),
        issues.getGroupIssueCount(undefined, lane, true),
      ]);
      return { counts, reads: tab.nerve.calls.length - before };
    }
    expect(await byNextPage({ group_by: field, sub_group_by: "priority" }, "L", "high")).toEqual({
      counts: [6, 5, 6],
      reads: 1,
    });
    expect(await byNextPage({ group_by: "state_id", sub_group_by: field }, "A", "L")).toEqual({
      counts: [6, 6, 5],
      reads: 1,
    });
  });

  it("a board's lane has as many as nerve once one has gone from a cell to the column beside by its next page", async () => {
    nerve = inL(["L"]);
    // in both columns, which may hold more together than the list has: in another lane, so that this one's may not
    nerve.set(of("s", 50, ["L", "M"], { priority: "low" }));
    const issues = await page({ group_by: field, sub_group_by: "priority" }, 2);
    nerve.set(of("d", 30, ["M"], at));
    await issues.fetchNextIssues("ws", "A", "L", "high");
    expect(
      await settled(issues, () => [
        issues.getGroupIssueCount("L"),
        issues.getGroupIssueCount("M"),
        issues.getGroupIssueCount(undefined, "high", true),
      ])
    ).toEqual([4, 3, 5]);
  });

  it("a board's column has as many as nerve once one has gone from a cell to the lane beside by its next page, and one from that lane", async () => {
    nerve = inL(["L"]);
    nerve.set(of("s", 50, ["L", "M"]));
    nerve.set(of("n", 60, ["M"], { priority: "low" }));
    const issues = await page({ group_by: field, sub_group_by: "priority" }, 2);
    nerve.set(of("d", 30, ["L"], { ...at, priority: "low" }));
    // the lane has as many as before, and the list as many as its columns may hold: what L has alone tells of it
    nerve.set(of("n", 60, ["M"], { ...at, priority: "low", archived_at: at.updated_at }));
    await issues.fetchNextIssues("ws", "A", "L", "high");
    expect(await settled(issues, flat(issues))).toEqual([6, 5, 2]);
  });

  it("a board's lanes have as many as nerve once one has gone from a cell to the lane beside by its next page", async () => {
    nerve = inL(["L"]);
    // in both groups, for which they may hold more together than the list has
    nerve.set(of("s", 50, ["L", "M"]));
    const lanes = await page({ group_by: field, sub_group_by: "priority" }, 2);
    nerve.set(of("d", 30, ["L"], { ...at, priority: "low" }));
    await lanes.fetchNextIssues("ws", "A", "L", "high");
    expect(
      await settled(lanes, () => ["high", "low"].map((lane) => lanes.getGroupIssueCount(undefined, lane, true)))
    ).toEqual([5, 1]);
  });

  it("a board's lane and column that a work item may share have as many as nerve too", async () => {
    nerve = new FakeIssueLists([of("a", 10, ["L"]), of("b", 20, ["M"])]);
    const moved = of("a", 11, ["L"], at);
    const lanes = await page({ group_by: field, sub_group_by: "priority" });
    nerve.set(moved);
    nerve.set(of("c", 30, ["L"]));
    changedElsewhere(tab, moved);
    expect(
      await settled(lanes, () => [lanes.total, lanes.getGroupIssueCount(undefined, "high", true)]),
      "the lane across its columns"
    ).toEqual([3, 3]);
    const columns = await page({ group_by: "state_id", sub_group_by: field });
    const again = of("a", 12, ["L"], { updated_at: "2026-10-28T13:00:00Z" });
    nerve.set(again);
    nerve.set(of("d", 40, ["M"]));
    nerve.set(of("e", 50, ["L"]));
    changedElsewhere(tab, again);
    expect(
      await settled(columns, () => [columns.total, columns.getGroupIssueCount("A")]),
      "the column across its lanes"
    ).toEqual([5, 5]);
  });

  it("is not read whole for the user's own change, which it counts by itself", async () => {
    nerve = new FakeIssueLists([of("a", 10, ["L"]), of("b", 20, ["M"])]);
    const issues = await page({ group_by: field });
    await archived("a");
    expect([flat(issues)(), wholeView(issues.currentList!).due()]).toEqual([[1, 0, 1], []]);
  });
});
