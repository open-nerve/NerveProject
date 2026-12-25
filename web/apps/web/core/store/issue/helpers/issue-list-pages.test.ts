/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// The pages of a list: read on from where it ends, and read again. Whatever order the user, the page and nerve's
// answers come in, what the list shows is nerve's list from its first row on, none left out, and a page asked for is
// read. nerve's list is FakeIssueLists, whose pages follow from the work items it holds as it is asked.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProjectIssueQuery } from "@/services/issue/issue-list.service";
import { problem, type Call } from "@/lib/auth/fake-nerve";
import { settle, track, until } from "@/lib/auth/fake-time";
import { FakeIssueLists } from "../fake-issue-lists";
import { deletedIssue, issueStoreTab, listIssue } from "../fake-issues";
import { IssueListBinding } from "./issue-list-binding";

vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: {}, publicClient: {} }));
const binding = vi.hoisted(() => ({ app: undefined as unknown }));
vi.mock("@/lib/store-context", () => ({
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
    expect(shown(list)).toBe("abcd");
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
    list.markMembershipStale(listIssue("a1", 0, { state_id: "A" }), undefined);
    holding = true;
    void list.refreshStale();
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
    expect(issues.getIssueLoader()).toBe("init-loader");
    nerve.answer(first);
    await until(() => read.settled, "the first read");
    expect([issues.getIssueLoader(), issues.getIssueLoader("")]).toEqual([undefined, undefined]);
    const again = track(issues.currentList!.fetchFirst());
    const second = await request(2);
    expect(issues.getIssueLoader()).toBe("mutation");
    nerve.answer(second);
    await until(() => again.settled, "the read again");
    expect(issues.getIssueLoader()).toBeUndefined();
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

  it("is a read again of the group that is read again, and none of the others", async () => {
    nerve = new FakeIssueLists(
      ["A", "B"].map((state_id, n) => listIssue(state_id.toLowerCase(), n * 10, { state_id }))
    );
    const { issues, first, read } = await opened({ group_by: "state_id" });
    nerve.answer(first);
    await until(() => read.settled, "the first read");
    const list = issues.currentList!;
    list.markMembershipStale(listIssue("a", 0, { state_id: "A" }), undefined);
    const again = track(list.refreshStale());
    const ofA = await request(2);
    expect([issues.getIssueLoader(), issues.getIssueLoader("A"), issues.getIssueLoader("B")]).toEqual([
      "mutation",
      "mutation",
      undefined,
    ]);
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
    const retry = track(list.retryFailed());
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
    const retry = track(list.retryFailed());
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
  list.markMembershipStale(listIssue("a", 0), undefined);
  await list.fetchNext();
  expect(shown(list)).toBe("abcd");
  expect(list.group()?.stale).toBe(true);
  await list.refreshStale();
  expect(list.group()?.stale).toBe(false);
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
