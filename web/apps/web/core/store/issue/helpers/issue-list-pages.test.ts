/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// The pages of a list: read on from where it ends, and read again. Whatever order the user, the page and nerve's
// answers come in, what the list shows is nerve's list from its first row on, none left out, and a page asked for is
// read. nerve's list is FakeIssueLists, whose pages follow from the work items it holds as it is asked. Changes made
// meanwhile and reads that fail have files of their own (issue-list-pages.changes.test.ts, .failures.test.ts).
import { describe, expect, it } from "vitest";
import { json, problem } from "@/lib/auth/fake-nerve";
import { settle, track, until } from "@/lib/auth/fake-time";
import { FakeIssueLists } from "../fake-issue-lists";
import { issueDetailOf, listIssue } from "../fake-issues";
import { changedElsewhere, deletedIssue, wholeView } from "../fake-issue-tab";
import {
  tab,
  nerve,
  held,
  listed,
  nth,
  states,
  bound,
  shown,
  nudged,
  movingByUser,
  movedByUser,
  request,
  quiet,
  serve,
  hold,
  letGo,
} from "./fake-list-pages";

describe("the next page, asked for while the list is read again", () => {
  it("waits for it, then goes on from where the list then ends: no row is left out", async () => {
    serve(listed("abcdef"));
    const list = bound();
    await list.fetchFirst();
    await list.fetchNext();
    expect(shown(list)).toBe("abcd");
    hold();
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
    serve(listed("abcdef"));
    const list = bound();
    await list.fetchFirst();
    hold();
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
    serve(listed("abcdef"));
    const list = bound();
    await list.fetchFirst();
    hold();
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
    serve(
      new FakeIssueLists(
        ["A", "B"].flatMap((state_id) =>
          ["1", "2", "3", "4"].map((id, n) => listIssue(state_id.toLowerCase() + id, n * 10, { state_id }))
        )
      )
    );
    const list = bound({ group_by: "state_id" });
    await list.fetchFirst();
    nudged("a1", 0, { state_id: "A" });
    hold();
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
    serve(listed("abcdef"));
    tab.app.issue.projectIssues.currentList = undefined;
    const issues = tab.app.issue.projectIssues;
    await issues.fetchIssues("ws", "A", { limit: 2, query: { order_by: "sort_order" } });
    const list = issues.currentList!;
    hold();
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
    serve(listed("abcdef"));
    const list = bound();
    await list.fetchFirst();
    hold();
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
    serve(listed("abcdefgh"));
    const list = bound();
    await list.fetchFirst();
    await list.fetchNext();
    await list.fetchNext();
    hold();
    nerve.set(listIssue("x", -10));
    const again = track(list.fetchFirst());
    nerve.answer(await request(1));
    await until(() => again.settled, "the read again");
    expect(shown(list)).toBe("xabcde");
    expect(asked()).toEqual([expect.objectContaining({ limit: "6", cursor: "first" })]);
    // and it goes on from there
    letGo();
    await list.fetchNext();
    expect(shown(list)).toBe("xabcdefg");
  });

  it("in requests of a hundred each beyond that, all shown with the last", async () => {
    serve(new FakeIssueLists(Array.from({ length: 400 }, (_, n) => listIssue(nth(n), n * 10))));
    const list = bound({ limit: 100 });
    await list.fetchFirst();
    await list.fetchNext();
    await list.fetchNext();
    const rows = () => list.group()!.rows.map((row) => row.id);
    expect(rows()).toHaveLength(300);
    hold();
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
    serve(states({ A: 6, B: 3, C: 1 }));
    const list = bound({ group_by: "state_id" });
    await list.fetchFirst();
    await list.fetchNext("A");
    await list.fetchNext("A");
    hold();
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
    serve(states({ A: 6, B: 3 }));
    const list = bound({ group_by: "state_id", sub_group_by: "priority" });
    await list.fetchFirst();
    await list.fetchNext("A", "none");
    nudged("a1", 0, { state_id: "A" });
    hold();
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
    serve(
      new FakeIssueLists(
        [..."abcdef"].map((id, n) => listIssue(id, n * 10)),
        2
      )
    );
    const list = bound({ limit: 5 });
    await list.fetchFirst();
    await list.fetchNext();
    await list.fetchNext();
    expect(shown(list)).toBe("abcdef");
    for (const id of "abc") nerve.remove(id);
    hold();
    const again = track(list.fetchFirst());
    nerve.answer(await request(1));
    nerve.answer(await request(2));
    await until(() => again.settled, "the read again");
    expect([shown(list), list.group()?.nextCursor]).toEqual(["def", null]);
    expect(held).toHaveLength(2);
  });

  it("keeps a change nerve makes between two of its pages, in its place and counted once", async () => {
    serve(states({ A: 4, B: 1 }));
    const list = bound({ group_by: "state_id", limit: 1 });
    await list.fetchFirst();
    await list.fetchNext("A");
    hold();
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
    serve(states({ A: count + 1, B: 1 }, most));
    const list = bound({ group_by: "state_id" });
    await list.fetchFirst();
    for (let rows = 2; rows < count; rows += 2) {
      // oxlint-disable-next-line no-await-in-loop -- Each page begins where the one before it ends.
      await list.fetchNext("A");
    }
    hold();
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
    serve(states({ A: 5, B: 4, C: 1 }));
    const list = bound({ group_by: "state_id" });
    await list.fetchFirst();
    await list.fetchNext("A");
    await list.fetchNext("B");
    hold();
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
    serve(
      new FakeIssueLists(
        [..."abcd"].map((id, n) => listIssue(id, n * 10)),
        2
      )
    );
    const list = bound();
    await list.fetchFirst();
    await list.fetchNext();
    nerve.set(listIssue("x", -10));
    hold();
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
    serve(
      new FakeIssueLists(
        [..."abcde"].map((id, n) => listIssue(id, n * 10)),
        2
      )
    );
    const list = bound();
    await list.fetchFirst();
    await list.fetchNext();
    nudged("a", 0);
    hold();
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

it("a next page voided by the deletion of a work item is sent again", async () => {
  serve(listed("abcdef"));
  const list = bound();
  await list.fetchFirst();
  hold();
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
  serve(listed("abcdef"));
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
    serve(listed("abcdef"));
    changedElsewhere(tab, listIssue("a", 0));
    const list = bound();
    if (which === "next") await list.fetchFirst();
    hold();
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
  serve(listed("abcdef"));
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
  serve(listed("abcdef"));
  const list = bound();
  await list.fetchFirst();
  hold();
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
