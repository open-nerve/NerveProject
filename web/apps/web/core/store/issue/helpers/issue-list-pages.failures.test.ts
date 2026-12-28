/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// What a list says it is read for, and what becomes of its reads that fail: what is retried, once, and what another read
// or a deletion has made void. The list and nerve's are fake-list-pages.ts's.
import { describe, expect, it } from "vitest";
import type { ProjectIssueQuery } from "@/lib/issue-list/queries";
import { problem } from "@/lib/auth/fake-nerve";
import { track, until } from "@/lib/auth/fake-time";
import { FakeIssueLists } from "../fake-issue-lists";
import { listIssue } from "../fake-issues";
import { deletedIssue, wholeView } from "../fake-issue-tab";
import {
  tab,
  nerve,
  held,
  listed,
  states,
  bound,
  shown,
  nudged,
  request,
  quiet,
  serve,
  hold,
  letGo,
} from "./fake-list-pages";

describe("what a list says it is read for", () => {
  /** The project page's list, two rows a group, its first read still out. */
  const opened = async (query: ProjectIssueQuery = {}) => {
    const issues = tab.app.issue.projectIssues;
    hold();
    const read = track(issues.fetchIssues("ws", "A", { limit: 2, query: { order_by: "sort_order", ...query } }));
    const first = await request(1);
    return { issues, first, read };
  };

  it("is a first read only while it has nothing to show, and a read again while it has", async () => {
    serve(listed("abc"));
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
    serve(listed("abc"));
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
    serve(new FakeIssueLists(["A", "B"].map((state_id, n) => listIssue(state_id.toLowerCase(), n * 10, { state_id }))));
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
    serve(listed("abc"));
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
    serve(listed("abc"));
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
    serve(states({ A: 4, B: 4 }));
    const list = bound({ group_by: "state_id" });
    await list.fetchFirst();
    hold();
    const [ofA, ofB] = [track(list.fetchNext("A")), track(list.fetchNext("B"))];
    await request(2);
    held[0]!.answer(problem(503, "server_busy"));
    await until(() => ofA.settled, "A's failure");
    held[1]!.answer(problem(500, "internal"));
    await until(() => ofB.settled, "B's failure");
    expect(list.error).toMatchObject({ status: 500 });
    letGo();
    await list.fetchNext("B");
    expect(list.error).toMatchObject({ status: 503 });
    await list.fetchNext("A");
    expect(list.error).toBeUndefined();
  });

  it("is retried from where the list ends once a read again of it is in", async () => {
    serve(listed("abcdef"));
    const list = bound();
    await list.fetchFirst();
    hold();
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
    serve(listed("abcdef"));
    const list = bound();
    await list.fetchFirst();
    hold();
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
    serve(states({ A: 2, B: 2, C: 2 }));
    const list = bound({ group_by: "state_id" });
    await list.fetchFirst();
    const respond = tab.nerve.respond!;
    tab.nerve.respond = (call) =>
      call.path === "/api/v0/issues/a1" ? call.answer(problem(503, "server_busy")) : respond(call);
    await tab.app.issue.issues.refreshAuthoritative("a1").catch(() => {});
    expect(list.error).toMatchObject({ status: 503 });
    hold();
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
    serve(states({ A: 3, B: 2 }));
    const list = bound({ group_by: "state_id" });
    await list.fetchFirst();
    if (what === "a group") nudged("a1", 0, { state_id: "A" });
    hold();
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
  serve(states({ A: 2, B: 2 }));
  const list = bound({ group_by: "state_id" });
  await list.fetchFirst();
  nudged("a1", 0, { state_id: "A" });
  hold();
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
