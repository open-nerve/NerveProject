/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// The pages of a list while its work items change: someone else's changes between two requests of one read, or between
// two pages, and the user's own. What the list shows is nerve's list, and what it cannot know of is read once more.
// The list and nerve's are fake-list-pages.ts's.
import { describe, expect, it } from "vitest";
import type { ProjectIssueQuery } from "@/lib/issue-list/queries";
import { json, problem } from "@/lib/auth/fake-nerve";
import { track, until } from "@/lib/auth/fake-time";
import { issueDetailOf, listIssue } from "../fake-issues";
import { deletedIssue, wholeView } from "../fake-issue-tab";
import { IssueListBinding } from "./issue-list-binding";
import {
  tab,
  nerve,
  held,
  listed,
  states,
  bound,
  shown,
  changed,
  nudged,
  movedByUser,
  request,
  quiet,
  serve,
  hold,
} from "./fake-list-pages";

describe("someone else's change between the requests of one read of a list", () => {
  /** The list by state, read again whole, its group A on to where it was: the request for that is out. */
  const readingOn = async (counts: Record<string, number>, pages: number, most?: number) => {
    serve(states(counts, most));
    const list = bound({ group_by: "state_id" });
    await list.fetchFirst();
    for (let page = 1; page < pages; page++) {
      // oxlint-disable-next-line no-await-in-loop -- Each page begins where the one before it ends.
      await list.fetchNext("A");
    }
    hold();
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
    serve(states({ A: 4, B: 4 }));
    const list = bound({ group_by: "state_id" });
    await list.fetchFirst();
    await list.fetchNext("A");
    await list.fetchNext("B");
    hold();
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
    serve(states({ A: count, B: 1 }));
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
      serve(listed("abcd"));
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
    serve(states({ A: 2, B: 2, C: 1 }));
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
  serve(states({ A: 5, B: 1 }));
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
    serve(states(counts));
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
    serve(listed("abc"));
    const list = bound({ limit: 50, priority: ["none"] });
    await list.fetchFirst();
    nudged("a", 0);
    nerve.remove("b");
    await wholeView(list).refreshStale();
    expect([shown(list), wholeView(list).due()]).toEqual(["ac", []]);
  });
});

it("a list to be read again whole is the same value once it is marked so again: nothing of it is drawn anew", async () => {
  serve(listed("ab"));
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
    serve(states({ A: 4, B: 1, C: 1 }));
    const list = bound({ group_by: "state_id" });
    await list.fetchFirst();
    await list.fetchNext("A");
    nerve.remove("a1");
    nerve.set(listIssue("d1", 0, { state_id: "D" }));
    await deletedIssue(tab, "a1");
    expect(list.due([{ group: "B" }])).toEqual([null]);
    hold();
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
