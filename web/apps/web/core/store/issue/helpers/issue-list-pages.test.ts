/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// The pages of a list: read on from where it ends, and read again. Whatever order the user, the page and nerve's
// answers come in, what the list shows is nerve's list from its first row on, none left out, and a page asked for is
// read. nerve's list is FakeIssueLists, whose pages follow from the work items it holds as it is asked.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Issue } from "@nerve/api-client";
import type { ProjectIssueQuery } from "@/services/issue/issue-list.service";
import { json, problem, type Call } from "@/lib/auth/fake-nerve";
import { settle, track, until } from "@/lib/auth/fake-time";
import { FakeIssueLists } from "../fake-issue-lists";
import {
  changedElsewhere,
  deletedIssue,
  issueDetailOf,
  issueStoreTab,
  listIssue,
  requestedIssue,
  wholeView,
} from "../fake-issues";
import { IssueListBinding } from "./issue-list-binding";

vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: {}, publicClient: {} }));
const binding = vi.hoisted(() => ({ app: undefined as unknown }));
vi.mock("@/hooks/store/store-context", () => ({
  get rootStore() {
    return binding.app;
  },
}));

const LIST = "/api/v0/projects/A/issues";
let tab: Awaited<ReturnType<typeof issueStoreTab>>;
let nerve: FakeIssueLists;
/** The list's requests nerve has not answered; the rest it answers at once, once held is off. */
let held: Call[];
let holding: boolean;
beforeEach(async () => {
  vi.useFakeTimers();
  tab = await issueStoreTab();
  binding.app = tab.app;
  held = [];
  holding = false;
  tab.nerve.respond = (call) => {
    if (call.method !== "GET" || call.path !== LIST) return;
    if (holding) held.push(call);
    else nerve.answer(call);
  };
});
afterEach(() => {
  tab.app.dispose();
  vi.useRealTimers();
});

/** nerve's list of the names, in their order. */
const listed = (names: string) => new FakeIssueLists([...names].map((id, n) => listIssue(id, n * 10)));
/** The IDs of a list too long for letters, in their order. */
const nth = (n: number) => String(n).padStart(3, "0");
/** nerve's list of so many work items of each state: a1, a2 and on of A; most is the most it gives in a page. */
const states = (counts: Record<string, number>, most?: number) =>
  new FakeIssueLists(
    Object.entries(counts).flatMap(([state_id, count]) =>
      Array.from({ length: count }, (_, n) => listIssue(`${state_id.toLowerCase()}${n + 1}`, n * 10, { state_id }))
    ),
    most
  );
const bound = (query: ProjectIssueQuery = {}) =>
  new IssueListBinding(tab.app.issue, {
    scope: "project",
    ...tab.app.issue.scope("ws", "A"),
    query: { order_by: "sort_order", limit: 2, ...query },
  });
const shown = (list: IssueListBinding, group = "") =>
  list
    .group(group)
    ?.rows.map((row) => row.id)
    .join("");
/** nerve holds the work item so by now; nobody has told the tab. */
const changed = (id: string, key: number, fields: Partial<Issue> = {}) =>
  nerve.set(listIssue(id, key, { ...fields, updated_at: "2026-10-29T00:00:00Z" }));
/** Someone else has moved the work item, of that place, a little within its group: the group is to be read again. */
const nudged = (id: string, key: number, fields: Partial<Issue> = {}) => {
  const now = listIssue(id, key + 1, { ...fields, updated_at: "2026-10-29T00:00:00Z" });
  nerve.set(now);
  changedElsewhere(tab, now);
};
/** The user moves the work item, of that place, to the state, and nerve has it there; gives what brings him the answer. */
const movingByUser = async (id: string, key: number, state_id: string) => {
  const { writes } = tab.app.issue;
  const sent = await requestedIssue(
    tab.nerve,
    () => writes.updateIssue(id, () => ({ state_id }), undefined, tab.app.issue.scope("ws", "A")),
    ["PATCH", `/api/v0/issues/${id}`]
  );
  const now = listIssue(id, key, { state_id, updated_at: "2026-10-30T00:00:00Z" });
  nerve.set(now);
  return async () => {
    sent.call.answer(json(200, { ...issueDetailOf(id), ...now }));
    await sent.promise;
  };
};
/** The user has moved it so. */
const movedByUser = async (...move: Parameters<typeof movingByUser>) => (await movingByUser(...move))();
/** The n-th request held, once it is sent. */
const request = async (n: number) => {
  await until(() => held.length >= n, `request ${n} for the list`);
  return held[n - 1]!;
};
/** Time for whatever would be sent by itself. */
const quiet = () => vi.advanceTimersByTimeAsync(100);

describe("the next page, asked for while the list is read again", () => {
  it("waits for it, then goes on from where the list then ends: no row is left out", async () => {
    nerve = listed("abcdef");
    const list = bound();
    await list.fetchFirst();
    await list.fetchNext();
    expect(shown(list)).toBe("abcd");
    holding = true;
    const again = track(list.fetchFirst());
    await request(1);
    const next = track(list.fetchNext());
    await quiet();
    expect(held, "asked by the cursor of a list about to be replaced").toHaveLength(1);
    nerve.answer(held[0]!);
    nerve.answer(await request(2));
    await until(() => again.settled && next.settled, "both reads");
    expect(shown(list)).toBe("abcdef");
  });

  it("starts after a row that came before it meanwhile", async () => {
    nerve = listed("abcdef");
    const list = bound();
    await list.fetchFirst();
    holding = true;
    void list.fetchFirst();
    await request(1);
    const next = track(list.fetchNext());
    nerve.set(listIssue("x", -10));
    nerve.answer(held[0]!);
    nerve.answer(await request(2));
    await until(() => next.settled, "the next page");
    expect(shown(list)).toBe("xabc");
  });

  it("is sent again, from where the list then ends, when it was already out as the read began", async () => {
    nerve = listed("abcdef");
    const list = bound();
    await list.fetchFirst();
    holding = true;
    const next = track(list.fetchNext());
    const overtaken = await request(1);
    void list.fetchFirst();
    nerve.set(listIssue("x", -10));
    nerve.answer(await request(2));
    nerve.answer(overtaken);
    nerve.answer(await request(3));
    await until(() => next.settled, "the next page");
    expect(shown(list)).toBe("xabc");
    await quiet();
    expect(held).toHaveLength(3);
  });

  it("waits for its own group's read again, and for no other's", async () => {
    nerve = new FakeIssueLists(
      ["A", "B"].flatMap((state_id) =>
        ["1", "2", "3", "4"].map((id, n) => listIssue(state_id.toLowerCase() + id, n * 10, { state_id }))
      )
    );
    const list = bound({ group_by: "state_id" });
    await list.fetchFirst();
    nudged("a1", 0, { state_id: "A" });
    holding = true;
    void wholeView(list).refreshStale();
    const again = await request(1);
    expect(again.query.group_key).toBe("A");
    const [ofA, ofB] = [track(list.fetchNext("A")), track(list.fetchNext("B"))];
    const nextOfB = await request(2);
    expect(nextOfB.query).toMatchObject({ group_key: "B", cursor: expect.any(String) });
    nerve.answer(nextOfB);
    await until(() => ofB.settled, "B's next page");
    expect([shown(list, "A"), shown(list, "B")]).toEqual(["a1a2", "b1b2b3b4"]);
    nerve.answer(again);
    nerve.answer(await request(3));
    await until(() => ofA.settled, "A's next page");
    expect(shown(list, "A")).toBe("a1a2a3a4");
  });

  it("is asked for once, however often the user asks, and the list says so from the first asking on", async () => {
    nerve = listed("abcdef");
    tab.app.issue.projectIssues.currentList = undefined;
    const issues = tab.app.issue.projectIssues;
    await issues.fetchIssues("ws", "A", { limit: 2, query: { order_by: "sort_order" } });
    const list = issues.currentList!;
    holding = true;
    void list.fetchFirst();
    await request(1);
    const asked = [track(list.fetchNext()), track(list.fetchNext())];
    expect(issues.getIssueLoader("")).toBe("pagination");
    nerve.answer(held[0]!);
    nerve.answer(await request(2));
    await until(() => asked.every(({ settled }) => settled), "the next page");
    await quiet();
    expect(held).toHaveLength(2);
    expect(issues.getIssueLoader("")).toBeUndefined();
    expect(shown(list)).toBe("abcd");
  });

  it("goes on from the list held when the read again fails", async () => {
    nerve = listed("abcdef");
    const list = bound();
    await list.fetchFirst();
    holding = true;
    const again = track(list.fetchFirst());
    const next = track(list.fetchNext());
    (await request(1)).answer(problem(503, "server_busy"));
    nerve.answer(await request(2));
    await until(() => again.settled && next.settled, "both reads");
    expect(again.error).toMatchObject({ status: 503 });
    expect(shown(list)).toBe("abcd");
    expect(list.error, "the read again is still to be retried").toMatchObject({ status: 503 });
  });
});

describe("a list read again comes back as far as the user has read it", () => {
  const asked = () => held.map(({ query }) => ({ ...query, cursor: query.cursor === undefined ? "first" : "on" }));

  it("in one request while a hundred rows are enough, whatever its page is", async () => {
    nerve = listed("abcdefgh");
    const list = bound();
    await list.fetchFirst();
    await list.fetchNext();
    await list.fetchNext();
    holding = true;
    nerve.set(listIssue("x", -10));
    const again = track(list.fetchFirst());
    nerve.answer(await request(1));
    await until(() => again.settled, "the read again");
    expect(shown(list)).toBe("xabcde");
    expect(asked()).toEqual([expect.objectContaining({ limit: "6", cursor: "first" })]);
    // and it goes on from there
    holding = false;
    await list.fetchNext();
    expect(shown(list)).toBe("xabcdefg");
  });

  it("in requests of a hundred each beyond that, all shown with the last", async () => {
    nerve = new FakeIssueLists(Array.from({ length: 400 }, (_, n) => listIssue(nth(n), n * 10)));
    const list = bound({ limit: 100 });
    await list.fetchFirst();
    await list.fetchNext();
    await list.fetchNext();
    const rows = () => list.group()!.rows.map((row) => row.id);
    expect(rows()).toHaveLength(300);
    holding = true;
    nerve.remove(nth(1));
    const again = track(list.fetchFirst());
    nerve.answer(await request(1));
    nerve.answer(await request(2));
    const last = await request(3);
    expect(rows().slice(0, 2), "before the last page is in").toEqual([nth(0), nth(1)]);
    nerve.answer(last);
    await until(() => again.settled, "the read again");
    expect(rows().slice(0, 2)).toEqual([nth(0), nth(2)]);
    expect([rows().length, rows().at(-1), list.value?.total]).toEqual([300, nth(300), 399]);
    expect(asked()).toEqual(["first", "on", "on"].map((cursor) => expect.objectContaining({ limit: "100", cursor })));
  });

  it("group by group: the list's own page of each, then each read further to where it was", async () => {
    nerve = states({ A: 6, B: 3, C: 1 });
    const list = bound({ group_by: "state_id" });
    await list.fetchFirst();
    await list.fetchNext("A");
    await list.fetchNext("A");
    holding = true;
    nerve.set(listIssue("a0", -10, { state_id: "A" }));
    nerve.remove("b1");
    const again = track(list.fetchFirst());
    nerve.answer(await request(1));
    const further = await request(2);
    expect([shown(list, "A"), shown(list, "B")], "before the last page is in").toEqual(["a1a2a3a4a5a6", "b1b2"]);
    nerve.answer(further);
    await until(() => again.settled, "the read again");
    expect(["A", "B", "C"].map((group) => shown(list, group))).toEqual(["a0a1a2a3a4a5", "b2b3", "c1"]);
    expect(["A", "B", "C"].map((group) => list.group(group)?.total)).toEqual([7, 2, 1]);
    expect(asked()).toEqual([
      expect.objectContaining({ limit: "2", cursor: "first" }),
      expect.objectContaining({ limit: "4", cursor: "on", group_key: "A" }),
    ]);
    await quiet();
    expect(held).toHaveLength(2);
  });

  it("and so does one group read again by itself, and one cell of a board's lane", async () => {
    nerve = states({ A: 6, B: 3 });
    const list = bound({ group_by: "state_id", sub_group_by: "priority" });
    await list.fetchFirst();
    await list.fetchNext("A", "none");
    nudged("a1", 0, { state_id: "A" });
    holding = true;
    nerve.remove("a1");
    const again = track(wholeView(list).refreshStale());
    nerve.answer(await request(1));
    await until(() => again.settled, "the cell's read again");
    expect(list.group("A", "none")?.rows.map((row) => row.id)).toEqual(["a2", "a3", "a4", "a5"]);
    expect(asked()).toEqual([
      expect.objectContaining({ limit: "4", cursor: "first", group_key: "A", sub_group_key: "none" }),
    ]);
  });

  it("goes on by nerve's cursor though a page is shorter than asked, and stops where nerve's list ends", async () => {
    nerve = new FakeIssueLists(
      [..."abcdef"].map((id, n) => listIssue(id, n * 10)),
      2
    );
    const list = bound({ limit: 5 });
    await list.fetchFirst();
    await list.fetchNext();
    await list.fetchNext();
    expect(shown(list)).toBe("abcdef");
    for (const id of "abc") nerve.remove(id);
    holding = true;
    const again = track(list.fetchFirst());
    nerve.answer(await request(1));
    nerve.answer(await request(2));
    await until(() => again.settled, "the read again");
    expect([shown(list), list.group()?.nextCursor]).toEqual(["def", null]);
    expect(held).toHaveLength(2);
  });

  it("keeps a change nerve makes between two of its pages, in its place and counted once", async () => {
    nerve = states({ A: 4, B: 1 });
    const list = bound({ group_by: "state_id", limit: 1 });
    await list.fetchFirst();
    await list.fetchNext("A");
    holding = true;
    const again = track(list.fetchFirst());
    nerve.answer(await request(1));
    const further = await request(2);
    const { writes } = tab.app.issue;
    const change = track(
      writes.updateIssue("a1", () => ({ state_id: "B" }), undefined, tab.app.issue.scope("ws", "A"))
    );
    await until(() => tab.nerve.calls.some(({ method }) => method === "PATCH"), "the change");
    const moved = listIssue("a1", 0, { state_id: "B", updated_at: "2026-10-29T00:00:00Z" });
    nerve.set(moved);
    tab.nerve.calls
      .find(({ method }) => method === "PATCH")!
      .answer(json(200, { ...moved, description_html: "", description_stripped: "" }));
    await until(() => change.settled, "nerve's answer");
    expect([shown(list, "A"), shown(list, "B")], "at once").toEqual(["a2", "a1b1"]);
    nerve.answer(further);
    await until(() => again.settled, "the read again");
    expect([shown(list, "A"), shown(list, "B")]).toEqual(["a2", "a1b1"]);
    expect([list.value?.total, list.group("A")?.total, list.group("B")?.total]).toEqual([5, 3, 2]);
  });

  it.each([
    ["in one request more", 4, undefined, "a3a4"],
    ["in as many as that takes", 6, 2, "a3a4a5a6"],
  ])("though the user moves away meanwhile what its first page gives: %s", async (_, count, most, left) => {
    nerve = states({ A: count + 1, B: 1 }, most);
    const list = bound({ group_by: "state_id" });
    await list.fetchFirst();
    for (let rows = 2; rows < count; rows += 2) {
      // oxlint-disable-next-line no-await-in-loop -- Each page begins where the one before it ends.
      await list.fetchNext("A");
    }
    holding = true;
    const again = track(list.fetchFirst());
    const first = await request(1);
    const before = json(200, nerve.page(first.query));
    await movedByUser("a1", 0, "B");
    await movedByUser("a2", 10, "B");
    expect(shown(list, "A"), "at once").toBe(left);
    first.answer(before);
    for (let n = 2; n <= count / 2; n++) {
      // oxlint-disable-next-line no-await-in-loop
      nerve.answer(await request(n));
    }
    await until(() => again.settled, "the read again");
    expect([shown(list, "A"), list.group("A")?.total]).toEqual([left, count - 1]);
    await quiet();
    expect(held).toHaveLength(count / 2);
  });

  it("though he hears that nerve has moved one into a group once that is read, another group still out", async () => {
    nerve = states({ A: 5, B: 4, C: 1 });
    const list = bound({ group_by: "state_id" });
    await list.fetchFirst();
    await list.fetchNext("A");
    await list.fetchNext("B");
    holding = true;
    const again = track(list.fetchFirst());
    const first = await request(1);
    const confirm = await movingByUser("c1", 0, "A");
    nerve.answer(first);
    const [ofA, ofB] = [await request(2), await request(3)];
    nerve.answer(ofA);
    await quiet();
    await confirm();
    expect(shown(list, "A"), "at once").toBe("a1c1a2a3a4");
    nerve.answer(ofB);
    nerve.answer(await request(4));
    await until(() => again.settled, "the read again");
    expect(["A", "B", "C"].map((group) => shown(list, group))).toEqual(["a1c1a2a3a4", "b1b2b3b4", ""]);
    expect(asked().slice(1)).toEqual(
      [
        { group_key: "A", limit: "2" },
        { group_key: "B", limit: "2" },
        { group_key: "A", limit: "1" },
      ].map((one) => expect.objectContaining(one))
    );
    await quiet();
    expect(held).toHaveLength(4);
  });

  it("stays as it was when one of its pages fails, and is read again whole by the retry", async () => {
    nerve = new FakeIssueLists(
      [..."abcd"].map((id, n) => listIssue(id, n * 10)),
      2
    );
    const list = bound();
    await list.fetchFirst();
    await list.fetchNext();
    nerve.set(listIssue("x", -10));
    holding = true;
    const again = track(list.fetchFirst());
    nerve.answer(await request(1));
    (await request(2)).answer(problem(503, "server_busy"));
    await until(() => again.settled, "its failure");
    expect(again.error).toMatchObject({ status: 503 });
    expect([shown(list), list.error]).toEqual(["abcd", again.error]);
    const retry = track(wholeView(list).retryFailed());
    nerve.answer(await request(3));
    nerve.answer(await request(4));
    await until(() => retry.settled, "the retry");
    expect([shown(list), list.error]).toEqual(["xabc", undefined]);
  });

  it("is to be begun anew once a work item is deleted among its pages", async () => {
    nerve = new FakeIssueLists(
      [..."abcde"].map((id, n) => listIssue(id, n * 10)),
      2
    );
    const list = bound();
    await list.fetchFirst();
    await list.fetchNext();
    nudged("a", 0);
    holding = true;
    const again = track(wholeView(list).refreshStale());
    nerve.answer(await request(1));
    const voided = await request(2);
    nerve.remove("a");
    await deletedIssue(tab, "a");
    nerve.answer(voided);
    await until(() => again.settled, "its end");
    expect([shown(list), wholeView(list).due(), again.error], "still to be read again").toEqual([
      "bcd",
      [null],
      undefined,
    ]);
    const anew = track(wholeView(list).refreshStale());
    nerve.answer(await request(3));
    nerve.answer(await request(4));
    await until(() => anew.settled, "the read begun anew");
    expect(held[2]!.query.cursor).toBeUndefined();
    expect([shown(list), wholeView(list).due()]).toEqual(["bcd", []]);
  });
});

describe("someone else's change between the requests of one read of a list", () => {
  /** The list by state, read again whole, its group A on to where it was: the request for that is out. */
  const readingOn = async (counts: Record<string, number>, pages: number, most?: number) => {
    nerve = states(counts, most);
    const list = bound({ group_by: "state_id" });
    await list.fetchFirst();
    for (let page = 1; page < pages; page++) {
      // oxlint-disable-next-line no-await-in-loop -- Each page begins where the one before it ends.
      await list.fetchNext("A");
    }
    holding = true;
    const again = track(list.fetchFirst());
    nerve.answer(await request(1));
    return { list, again, further: await request(2) };
  };
  const whole = (list: IssueListBinding) => [shown(list, "A"), list.group("A")?.total, wholeView(list).due()];

  it.each([
    ["comes forward, over the place read to", () => changed("a5", -10, { state_id: "A" }), "a5a1a2a3a4a6"],
    ["is new, before that place", () => changed("a0", -10, { state_id: "A" }), "a0a1a2a3a4a5"],
    ["leaves the group from before that place", () => nerve.remove("a1"), "a2a3a4a5a6"],
  ])("has the group read once more, for a work item that %s", async (_, change, after) => {
    const { list, again, further } = await readingOn({ A: 6, B: 1 }, 3);
    change();
    nerve.answer(further);
    const more = await request(3);
    expect(more.query).toMatchObject({ group_key: "A", limit: "6" });
    expect(more.query).not.toHaveProperty("cursor");
    expect(shown(list, "A"), "until it is whole").toBe("a1a2a3a4a5a6");
    nerve.answer(more);
    await until(() => again.settled, "the read again");
    await quiet();
    expect(whole(list)).toEqual([after, nerve.page({ group_by: "state_id", group_key: "A" }).total, []]);
    expect(held).toHaveLength(3);
  });

  it("has that group alone read once more, and none that adds up beside it", async () => {
    nerve = states({ A: 4, B: 4 });
    const list = bound({ group_by: "state_id" });
    await list.fetchFirst();
    await list.fetchNext("A");
    await list.fetchNext("B");
    holding = true;
    const again = track(list.fetchFirst());
    nerve.answer(await request(1));
    const further = [await request(2), await request(3)];
    changed("a4", -10, { state_id: "A" });
    for (const one of further) nerve.answer(one);
    const more = await request(4);
    expect(more.query).toMatchObject({ group_key: "A", limit: "4" });
    nerve.answer(more);
    await until(() => again.settled, "the read again");
    await quiet();
    expect([shown(list, "A"), shown(list, "B")]).toEqual(["a4a1a2a3", "b1b2b3b4"]);
    expect(held).toHaveLength(4);
  });

  it("has the group read once more only, though it changes once more between the requests of that", async () => {
    const { list, again, further } = await readingOn({ A: 4, B: 1 }, 2, 2);
    changed("a4", -10, { state_id: "A" });
    nerve.answer(further);
    nerve.answer(await request(3));
    const last = await request(4);
    changed("a3", -20, { state_id: "A" });
    nerve.answer(last);
    await until(() => again.settled, "the read again");
    await quiet();
    expect(whole(list)).toEqual(["a4a1a2", 4, []]);
    expect(held).toHaveLength(4);
  });

  it("has nothing more read where it is the user's own, which the read goes by", async () => {
    const { list, again, further } = await readingOn({ A: 4, B: 1 }, 2);
    const { writes } = tab.app.issue;
    const moved = listIssue("a1", 0, { state_id: "B", updated_at: "2026-10-29T00:00:00Z" });
    const change = track(
      writes.updateIssue("a1", () => ({ state_id: "B" }), undefined, tab.app.issue.scope("ws", "A"))
    );
    await until(() => tab.nerve.calls.some(({ method }) => method === "PATCH"), "the change");
    nerve.set(moved);
    tab.nerve.calls.find(({ method }) => method === "PATCH")!.answer(json(200, { ...issueDetailOf("a1"), ...moved }));
    await until(() => change.settled, "nerve's answer");
    nerve.answer(further);
    await until(() => again.settled, "the read again");
    await quiet();
    expect(held).toHaveLength(2);
    expect([shown(list, "A"), list.group("A")?.total, shown(list, "B")]).toEqual(["a2a3a4", 3, "a1b1"]);
  });

  it("has nothing more read where the group goes on: its next page says the rest", async () => {
    const { list, again, further } = await readingOn({ A: 8, B: 1 }, 3);
    nerve.remove("a1");
    nerve.answer(further);
    await until(() => again.settled, "the read again");
    await quiet();
    expect(held).toHaveLength(2);
    expect(list.group("A")?.nextCursor).not.toBeNull();
  });
});

describe("someone else's change between two pages that the user asks for", () => {
  /** The list by state, its group A of so many read on by the user once more, nerve's list changed before that. */
  const readOn = async (count: number, change: () => void) => {
    nerve = states({ A: count, B: 1 });
    const list = bound({ group_by: "state_id" });
    await list.fetchFirst();
    change();
    await list.fetchNext("A");
    return list;
  };
  /** What is due read again until nothing is, as the page does it; gives how many times. */
  const settled = async (list: IssueListBinding) => {
    let times = 0;
    while (wholeView(list).due().length) {
      ++times;
      // oxlint-disable-next-line no-await-in-loop -- What a read brings may leave more to be read.
      await wholeView(list).refreshStale();
    }
    return times;
  };
  const whole = (list: IssueListBinding) =>
    ["A", "B"].map((group) => `${shown(list, group)} ${list.group(group)?.total}`);

  it.each([
    ["has left it", () => changed("a1", 5, { state_id: "B" }), 2, ["a2a3a4 3", "b1a1 2"], ["a2a3a4 3", "b1a1 2"]],
    [
      "is new, before the place read to",
      () => changed("a0", -10, { state_id: "A" }),
      1,
      ["a0a1a2a3 5", "b1 1"],
      ["a0a1a2a3a4 5", "b1 1"],
    ],
    [
      "comes forward, over that place",
      () => changed("a4", -10, { state_id: "A" }),
      1,
      ["a4a1a2 4", "b1 1"],
      ["a4a1a2a3 4", "b1 1"],
    ],
  ])("has a group read to its end read again, for a work item that %s", async (_, change, times, after, further) => {
    const list = await readOn(4, change);
    expect(wholeView(list).due(), "as its rows are not as many as nerve counts").toEqual([{ group: "A" }]);
    expect(await settled(list)).toBe(times);
    expect(whole(list), "as far as the user had read").toEqual(after);
    await list.fetchNext("A");
    expect([whole(list), wholeView(list).due()], "and on, by the next page").toEqual([further, []]);
  });

  it("is counted out once as the user moves it on, who has not been told that it had left the group", async () => {
    const list = await readOn(4, () => changed("a1", 5, { state_id: "B" }));
    expect(shown(list, "A")).toBe("a1a2a3a4");
    await settled(list);
    const { writes } = tab.app.issue;
    const change = track(
      writes.updateIssue("a1", () => ({ state_id: "C" }), undefined, tab.app.issue.scope("ws", "A"))
    );
    await until(() => tab.nerve.calls.some(({ method }) => method === "PATCH"), "the change");
    const moved = listIssue("a1", 5, { state_id: "C", updated_at: "2026-10-30T00:00:00Z" });
    nerve.set(moved);
    tab.nerve.calls.find(({ method }) => method === "PATCH")!.answer(json(200, { ...issueDetailOf("a1"), ...moved }));
    await until(() => change.settled, "nerve's answer");
    expect([whole(list), wholeView(list).due()]).toEqual([["a2a3a4 3", "b1 1"], []]);
  });

  it("has nothing more read where the group goes on: its next page says the rest", async () => {
    const list = await readOn(6, () => nerve.remove("a1"));
    expect([list.group("A")?.nextCursor, wholeView(list).due()]).toEqual([expect.any(String), []]);
  });

  it("has nothing more read where the rows are as many as nerve counts", async () => {
    const list = await readOn(4, () => changed("a4", 15, { state_id: "A" }));
    expect([shown(list, "A"), wholeView(list).due()]).toEqual(["a1a2a4a3", []]);
  });
});

describe("someone else's change that a read of a list brings", () => {
  it.each(["from its start", "on"])(
    "is in the list read %s, and to be read again in the others it moved in",
    async (how) => {
      nerve = listed("abcd");
      const [list, other] = [bound(), bound({ limit: 50 })];
      await list.fetchFirst();
      await other.fetchFirst();
      changed("d", how === "on" ? 15 : -5);
      await (how === "on" ? list.fetchNext() : list.fetchFirst());
      expect([shown(list), wholeView(list).due()]).toEqual([how === "on" ? "abdc" : "da", []]);
      expect([shown(other), wholeView(other).due()]).toEqual(["abcd", [{ group: "" }]]);
    }
  );

  it("is in the group read again, and to be read again in the one of the list that it left", async () => {
    nerve = states({ A: 2, B: 2, C: 1 });
    const list = bound({ group_by: "state_id" });
    await list.fetchFirst();
    nudged("a1", 0, { state_id: "A" });
    changed("b1", 5, { state_id: "A" });
    await wholeView(list).refreshStale();
    expect(
      ["A", "B"].map((group) => shown(list, group)),
      "until B is read again"
    ).toEqual(["a1b1", "b1b2"]);
    expect(wholeView(list).due()).toEqual([{ group: "B" }]);
    await wholeView(list).refreshStale();
    expect(["A", "B", "C"].map((group) => shown(list, group))).toEqual(["a1b1", "b2", "c1"]);
    expect([wholeView(list).due(), list.total]).toEqual([[], 5]);
  });
});

it("a work item the user moves past where its group was read again to is on the group's next page, not at its end", async () => {
  nerve = states({ A: 5, B: 1 });
  const list = bound({ group_by: "state_id" });
  await list.fetchFirst();
  await list.fetchNext("A");
  expect(shown(list, "A")).toBe("a1a2a3a4");
  // two came before those he sees: as many rows as before reach less far
  for (const [n, id] of ["n1", "n2"].entries()) changed(id, n + 2, { state_id: "A" });
  nudged("a1", 0, { state_id: "A" });
  await wholeView(list).refreshStale();
  expect(shown(list, "A")).toBe("a1n1n2a2");
  // between a3, which he saw before, and a4: neither is read
  await movedByUser("b1", 25, "A");
  expect([shown(list, "A"), list.group("A")?.total, wholeView(list).due()]).toEqual(["a1n1n2a2", 8, []]);
  await list.fetchNext("A");
  expect(shown(list, "A")).toBe("a1n1n2a2a3b1");
});

describe("a work item that a group had, and its read again does not bring", () => {
  /** The list by state, its group A to be read again for a1, which has moved a little in it. */
  const opened = async (counts: Record<string, number>, query: ProjectIssueQuery = {}) => {
    nerve = states(counts);
    const list = bound({ group_by: "state_id", ...query });
    await list.fetchFirst();
    nudged("a1", 0, { state_id: "A" });
    expect(wholeView(list).due()).toEqual([{ group: "A" }]);
    return list;
  };

  it("is looked for in the whole list, read once: someone else has moved it to another group", async () => {
    const list = await opened({ A: 3, B: 1 }, { limit: 50 });
    changed("a2", 15, { state_id: "B" });
    await wholeView(list).refreshStale();
    expect([shown(list, "A"), wholeView(list).due()]).toEqual(["a1a3", [null]]);
    await wholeView(list).refreshStale();
    expect([shown(list, "A"), shown(list, "B"), wholeView(list).due()]).toEqual(["a1a3", "b1a2", []]);
    expect([list.group("A")?.total, list.group("B")?.total, list.total]).toEqual([2, 2, 4]);
  });

  it("is looked for though the group goes on: it came before the last one read", async () => {
    const list = await opened({ A: 5, B: 1 }, { limit: 3 });
    changed("a2", 15, { state_id: "B" });
    await wholeView(list).refreshStale();
    expect([shown(list, "A"), list.group("A")?.nextCursor, wholeView(list).due()]).toEqual([
      "a1a3a4",
      expect.any(String),
      [null],
    ]);
  });

  it("is on the next page when others came before it: nothing more is read", async () => {
    const list = await opened({ A: 3, B: 1 });
    changed("a0", -10, { state_id: "A" });
    await wholeView(list).refreshStale();
    expect([shown(list, "A"), wholeView(list).due()]).toEqual(["a0a1", []]);
    await list.fetchNext("A");
    expect(shown(list, "A")).toBe("a0a1a2a3");
  });

  it("is not looked for where the tab knows why: moved on, moved elsewhere, or gone from nerve", async () => {
    const list = await opened({ A: 6, B: 1 }, { limit: 4 });
    // beyond the four the group shows, and to the other group, which is to be read again for it
    nudged("a2", 45, { state_id: "A" });
    nudged("a3", 25, { state_id: "B" });
    nerve.remove("a4");
    tab.nerve.respond = (
      (respond) => (call) =>
        call.path === "/api/v0/issues/a4" ? call.answer(problem(404, "issue.not_found")) : respond(call)
    )(tab.nerve.respond!);
    await tab.app.issue.issues.refreshAuthoritative("a4");
    await list.refreshStale([{ group: "A" }]);
    expect([shown(list, "A"), wholeView(list).due()]).toEqual(["a1a5a2a6", [{ group: "B" }]]);
  });

  it("has left a list without groups, which was read whole for it", async () => {
    nerve = listed("abc");
    const list = bound({ limit: 50, priority: ["none"] });
    await list.fetchFirst();
    nudged("a", 0);
    nerve.remove("b");
    await wholeView(list).refreshStale();
    expect([shown(list), wholeView(list).due()]).toEqual(["ac", []]);
  });
});

it("a list to be read again whole is the same value once it is marked so again: nothing of it is drawn anew", async () => {
  nerve = listed("ab");
  const list = bound();
  await list.fetchFirst();
  const mark = () => tab.app.issue.markScopeListsStale(tab.app.issue.scope("ws", "A"));
  mark();
  const { value } = list;
  mark();
  expect(list.value).toBe(value);
  expect(wholeView(list).due()).toEqual([null]);
});

describe("a list of a project a work item is deleted from", () => {
  it("is read again whole and once, whatever groups are displayed, each down to where the user has read it", async () => {
    nerve = states({ A: 4, B: 1, C: 1 });
    const list = bound({ group_by: "state_id" });
    await list.fetchFirst();
    await list.fetchNext("A");
    nerve.remove("a1");
    nerve.set(listIssue("d1", 0, { state_id: "D" }));
    await deletedIssue(tab, "a1");
    expect(list.due([{ group: "B" }])).toEqual([null]);
    holding = true;
    const again = track(list.refreshStale([{ group: "B" }]));
    const whole = await request(1);
    expect(whole.query).not.toHaveProperty("group_key");
    expect(wholeView(list).due(), "being read").toEqual([]);
    nerve.answer(whole);
    nerve.answer(await request(2));
    await until(() => again.settled, "the list, read again");
    expect(["A", "B", "C", "D"].map((group) => shown(list, group))).toEqual(["a2a3a4", "b1", "c1", "d1"]);
    expect([list.total, wholeView(list).due(), held.length]).toEqual([6, [], 2]);
  });
});

describe("what a list says it is read for", () => {
  /** The project page's list, two rows a group, its first read still out. */
  const opened = async (query: ProjectIssueQuery = {}) => {
    const issues = tab.app.issue.projectIssues;
    holding = true;
    const read = track(issues.fetchIssues("ws", "A", { limit: 2, query: { order_by: "sort_order", ...query } }));
    const first = await request(1);
    return { issues, first, read };
  };

  it("is a first read only while it has nothing to show, and a read again while it has", async () => {
    nerve = listed("abc");
    const { issues, first, read } = await opened();
    const whole = () => [issues.getIssueLoader(), issues.currentList!.loader(null)];
    expect(whole()).toEqual(["init-loader", "init-loader"]);
    nerve.answer(first);
    await until(() => read.settled, "the first read");
    expect([issues.getIssueLoader(), issues.getIssueLoader("")]).toEqual([undefined, undefined]);
    const again = track(issues.currentList!.fetchFirst());
    const second = await request(2);
    expect(whole()).toEqual(["mutation", "mutation"]);
    nerve.answer(second);
    await until(() => again.settled, "the read again");
    expect(whole()).toEqual([undefined, undefined]);
  });

  it("is a first read again once the caller has lost the project and got it back", async () => {
    nerve = listed("abc");
    const { issues, first, read } = await opened();
    nerve.answer(first);
    await until(() => read.settled, "the first read");
    const { project } = tab.app.projectRoot;
    project.confirmProject(tab.project, (one) => ({ ...one, member_role: null }));
    project.confirmProject(tab.project, (one) => ({ ...one, member_role: 15 }));
    void issues.currentList!.fetchFirst();
    await request(2);
    expect(issues.getIssueLoader()).toBe("init-loader");
  });

  it("is a read again of the group that is read again, and none of the others nor of the list as a whole", async () => {
    nerve = new FakeIssueLists(
      ["A", "B"].map((state_id, n) => listIssue(state_id.toLowerCase(), n * 10, { state_id }))
    );
    const { issues, first, read } = await opened({ group_by: "state_id" });
    nerve.answer(first);
    await until(() => read.settled, "the first read");
    nudged("a", 0, { state_id: "A" });
    const again = track(wholeView(issues.currentList!).refreshStale());
    const ofA = await request(2);
    expect([issues.getIssueLoader(), issues.getIssueLoader("A"), issues.getIssueLoader("B")]).toEqual([
      "mutation",
      "mutation",
      undefined,
    ]);
    expect(issues.currentList!.loader(null)).toBeUndefined();
    nerve.answer(ofA);
    await until(() => again.settled, "A's read again");
    expect([issues.getIssueLoader(), issues.getIssueLoader("A")]).toEqual([undefined, undefined]);
  });

  it("is the next page of the group whose next page is read, not a read again of the list", async () => {
    nerve = listed("abc");
    const { issues, first, read } = await opened();
    nerve.answer(first);
    await until(() => read.settled, "the first read");
    const next = track(issues.currentList!.fetchNext());
    const second = await request(2);
    expect([issues.getIssueLoader(), issues.getIssueLoader("")]).toEqual([undefined, "pagination"]);
    nerve.answer(second);
    await until(() => next.settled, "the next page");
    expect(issues.getIssueLoader("")).toBeUndefined();
  });

  it("is nothing while one of its work items is read again", async () => {
    nerve = listed("abc");
    const { issues, first, read } = await opened();
    nerve.answer(first);
    await until(() => read.settled, "the first read");
    void tab.app.issue.issues.refreshAuthoritative("a").catch(() => undefined);
    await until(() => tab.nerve.to("/api/v0/issues/a").length === 1, "the work item's read again");
    expect([issues.getIssueLoader(), issues.getIssueLoader("")]).toEqual([undefined, undefined]);
  });
});

describe("a next page that failed", () => {
  it("is what the list says failed, until it is read: then another that failed before it", async () => {
    nerve = states({ A: 4, B: 4 });
    const list = bound({ group_by: "state_id" });
    await list.fetchFirst();
    holding = true;
    const [ofA, ofB] = [track(list.fetchNext("A")), track(list.fetchNext("B"))];
    await request(2);
    held[0]!.answer(problem(503, "server_busy"));
    await until(() => ofA.settled, "A's failure");
    held[1]!.answer(problem(500, "internal"));
    await until(() => ofB.settled, "B's failure");
    expect(list.error).toMatchObject({ status: 500 });
    holding = false;
    await list.fetchNext("B");
    expect(list.error).toMatchObject({ status: 503 });
    await list.fetchNext("A");
    expect(list.error).toBeUndefined();
  });

  it("is retried from where the list ends once a read again of it is in", async () => {
    nerve = listed("abcdef");
    const list = bound();
    await list.fetchFirst();
    holding = true;
    const failed = track(list.fetchNext());
    (await request(1)).answer(problem(503, "server_busy"));
    await until(() => failed.settled, "the next page's failure");
    void list.fetchFirst();
    await request(2);
    const retry = track(wholeView(list).retryFailed());
    await quiet();
    expect(held, "sent by the cursor of a list about to be replaced").toHaveLength(2);
    nerve.set(listIssue("x", -10));
    nerve.answer(held[1]!);
    nerve.answer(await request(3));
    await until(() => retry.settled, "the retry");
    expect(shown(list)).toBe("xabc");
    expect(list.error).toBeUndefined();
  });

  it("is retried after the read of the list that failed beside it", async () => {
    nerve = listed("abcdef");
    const list = bound();
    await list.fetchFirst();
    holding = true;
    const failures = [track(list.fetchNext()), track(list.fetchFirst())];
    (await request(2)).answer(problem(503, "server_busy"));
    // voided as the read again began, the next page is sent anew, and fails too
    nerve.answer(held[0]!);
    (await request(3)).answer(problem(503, "server_busy"));
    await until(() => failures.every(({ settled }) => settled), "both failures");
    const retry = track(wholeView(list).retryFailed());
    await quiet();
    expect(held).toHaveLength(4);
    expect(held[3]!.query.cursor, "the list first").toBeUndefined();
    nerve.set(listIssue("x", -10));
    nerve.answer(held[3]!);
    nerve.answer(await request(5));
    await until(() => retry.settled, "the retry");
    expect(shown(list)).toBe("xabc");
    expect(list.error).toBeUndefined();
  });
});

describe("a retry, nerve still unable to give one of the work items", () => {
  /** The list by state, its work item a1 one that nerve fails to give each time it is asked. */
  const opened = async () => {
    nerve = states({ A: 2, B: 2, C: 2 });
    const list = bound({ group_by: "state_id" });
    await list.fetchFirst();
    const respond = tab.nerve.respond!;
    tab.nerve.respond = (call) =>
      call.path === "/api/v0/issues/a1" ? call.answer(problem(503, "server_busy")) : respond(call);
    await tab.app.issue.issues.refreshAuthoritative("a1").catch(() => {});
    expect(list.error).toMatchObject({ status: 503 });
    holding = true;
    return list;
  };
  const groups = () => held.map(({ query }) => query.group_key);

  it("reads what is stale beside it of the groups displayed, which waited for this", async () => {
    const list = await opened();
    nudged("b1", 0, { state_id: "B" });
    nudged("c1", 0, { state_id: "C" });
    const retry = track(list.retryFailed([{ group: "A" }, { group: "B" }]));
    nerve.answer(await request(1));
    await until(() => retry.settled, "the retry");
    await quiet();
    expect(groups()).toEqual(["B"]);
    expect([list.group("B")?.stale, list.group("C")?.stale]).toEqual([false, true]);
    expect([retry.error, list.error]).toEqual([
      expect.objectContaining({ status: 503 }),
      expect.objectContaining({ status: 503 }),
    ]);
  });

  it("asks once for a group that nerve refuses again", async () => {
    const list = await opened();
    nudged("b1", 0, { state_id: "B" });
    const refused = track(list.refreshStale([{ group: "B" }]));
    (await request(1)).answer(problem(500, "internal"));
    await until(() => refused.settled, "the refusal");
    const retry = track(list.retryFailed([{ group: "B" }]));
    (await request(2)).answer(problem(500, "internal"));
    await until(() => retry.settled, "the retry");
    await quiet();
    expect(groups()).toEqual(["B", "B"]);
    expect(list.group("B")?.stale).toBe(true);
  });
});

describe("a read that failed, asked for again and overtaken", () => {
  /** The list by state, a read of its group A, or of the whole of it, refused by nerve. */
  const refused = async (what: string) => {
    nerve = states({ A: 3, B: 2 });
    const list = bound({ group_by: "state_id" });
    await list.fetchFirst();
    if (what === "a group") nudged("a1", 0, { state_id: "A" });
    holding = true;
    const failed = track<unknown>(what === "a group" ? wholeView(list).refreshStale() : list.fetchFirst());
    (await request(1)).answer(problem(503, "server_busy"));
    await until(() => failed.settled, "the refusal");
    expect(list.error).toMatchObject({ status: 503 });
    return list;
  };
  const groups = () => held.map(({ query }) => query.group_key ?? "all");

  it.each(["a group", "the whole list"])(
    "by a deletion, is no failure any more: one retry of %s reads the list as it is then",
    async (what) => {
      const list = await refused(what);
      const retry = track(wholeView(list).retryFailed());
      const voided = await request(2);
      nerve.remove("b1");
      await deletedIssue(tab, "b1");
      nerve.answer(voided);
      nerve.answer(await request(3));
      await until(() => retry.settled, "the retry");
      expect(groups()).toEqual(what === "a group" ? ["A", "A", "all"] : ["all", "all", "all"]);
      expect([retry.error, list.error, wholeView(list).due(), shown(list, "B")]).toEqual([
        undefined,
        undefined,
        [],
        "b2",
      ]);
    }
  );

  it("by a deletion, waits for no retry where the page itself had asked", async () => {
    const list = await refused("the whole list");
    const again = track(list.fetchFirst());
    const voided = await request(2);
    nerve.remove("b1");
    await deletedIssue(tab, "b1");
    nerve.answer(voided);
    await until(() => again.settled, "its end");
    expect([list.error, wholeView(list).due()]).toEqual([undefined, [null]]);
  });

  it("by another read that fails, is to be retried still", async () => {
    const list = await refused("the whole list");
    const older = track(list.fetchFirst());
    const newer = track(list.fetchFirst());
    (await request(3)).answer(problem(500, "internal"));
    await until(() => newer.settled, "the newer read's failure");
    nerve.answer(held[1]!);
    await until(() => older.settled, "the older read's end");
    expect(list.error).toMatchObject({ status: 500 });
  });
});

it("a group nerve refused to read again is not asked for by itself, retried while the whole list is being read", async () => {
  nerve = states({ A: 2, B: 2 });
  const list = bound({ group_by: "state_id" });
  await list.fetchFirst();
  nudged("a1", 0, { state_id: "A" });
  holding = true;
  const refused = track(wholeView(list).refreshStale());
  (await request(1)).answer(problem(503, "server_busy"));
  await until(() => refused.settled, "the refusal");
  const again = track(list.fetchFirst());
  await request(2);
  const retry = track(wholeView(list).retryFailed());
  await quiet();
  expect(held.map(({ query }) => query.group_key)).toEqual(["A", undefined]);
  nerve.answer(held[1]!);
  await until(() => again.settled && retry.settled, "the list");
  expect([list.error, wholeView(list).due()]).toEqual([undefined, []]);
});

it("a next page voided by the deletion of a work item is sent again", async () => {
  nerve = listed("abcdef");
  const list = bound();
  await list.fetchFirst();
  holding = true;
  const next = track(list.fetchNext());
  const voided = await request(1);
  nerve.remove("a");
  await deletedIssue(tab, "a");
  nerve.answer(voided);
  nerve.answer(await request(2));
  await until(() => next.settled, "the next page");
  expect(shown(list)).toBe("bcd");
});

it("a next page leaves the rows before it to be read again, when they were", async () => {
  nerve = listed("abcdef");
  const list = bound();
  await list.fetchFirst();
  nudged("a", 0);
  await list.fetchNext();
  expect(shown(list)).toBe("abcd");
  expect(list.group()?.stale).toBe(true);
  await wholeView(list).refreshStale();
  expect(list.group()?.stale).toBe(false);
});

it.each(["first", "next"])(
  "the %s page, come as a work item of the list is read again after a write, is asked for once more: nobody else does",
  async (which) => {
    nerve = listed("abcdef");
    changedElsewhere(tab, listIssue("a", 0));
    const list = bound();
    if (which === "next") await list.fetchFirst();
    holding = true;
    const page = track(which === "next" ? list.fetchNext() : list.fetchFirst());
    const early = await request(1);
    const written = track(tab.app.issue.issues.refreshAuthoritative("a", { afterWrite: true }));
    await until(() => tab.nerve.to("/api/v0/issues/a").length === 1, "the work item, read again");
    nerve.answer(early);
    const again = await request(2);
    expect(again.query).toEqual(early.query);
    expect([shown(list), list.loader(), list.loader({ group: "" })]).toEqual(
      which === "next" ? ["ab", undefined, "pagination"] : [undefined, "init-loader", undefined]
    );
    nerve.answer(again);
    await until(() => shown(list) === (which === "next" ? "abcd" : "ab"), "the page");
    tab.nerve.to("/api/v0/issues/a")[0]!.answer(json(200, { ...issueDetailOf("a"), ...listIssue("a", 0) }));
    await until(() => page.settled && written.settled, "both reads");
    await quiet();
    expect([list.loader(), list.loader({ group: "" }), wholeView(list).due(), held.length]).toEqual([
      undefined,
      undefined,
      [],
      2,
    ]);
  }
);

it("a next page leaves a list to be read again whole, when it was", async () => {
  nerve = listed("abcdef");
  const list = bound();
  await list.fetchFirst();
  nerve.remove("a");
  await deletedIssue(tab, "a");
  await list.fetchNext();
  expect([shown(list), wholeView(list).due()]).toEqual(["bcd", [null]]);
  await wholeView(list).refreshStale();
  expect([shown(list), wholeView(list).due()]).toEqual(["bcd", []]);
});

it("a next page asked for as the caller loses the project is not read", async () => {
  nerve = listed("abcdef");
  const list = bound();
  await list.fetchFirst();
  holding = true;
  void list.fetchFirst();
  await request(1);
  const next = list.fetchNext();
  tab.app.projectRoot.project.confirmProject(tab.project, (project) => ({ ...project, member_role: null }));
  nerve.answer(held[0]!);
  expect((await settle(next, "the next page")).value).toBeUndefined();
  await quiet();
  expect(held).toHaveLength(1);
  expect(shown(list)).toBeUndefined();
});
