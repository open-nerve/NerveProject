/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// How many lists a store keeps: the one in use and the two used before it. One used longer ago is let go: no write is
// counted into it any more, a read of it still out brings nothing into it and none is sent after that, while what the
// user did on it before still ends as he meant it. nerve's lists are FakeIssueLists, answered at once unless the test
// holds them.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { json, type Call } from "@/lib/auth/fake-nerve";
import { track, until } from "@/lib/auth/fake-time";
import type { IssueRootStore } from "../root.store";
import { FakeIssueLists } from "../fake-issue-lists";
import { issueDetailOf, issueStoreTab, listIssue, requestedIssue } from "../fake-issues";
import type { IssueListBinding } from "./issue-list-binding";

vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: {}, publicClient: {} }));
const binding = vi.hoisted(() => ({ app: undefined as unknown }));
vi.mock("@/hooks/store/store-context", () => ({
  get rootStore() {
    return binding.app;
  },
}));

let tab: Awaited<ReturnType<typeof issueStoreTab>>;
let root: IssueRootStore;
let nerve: FakeIssueLists;
/** The reads of a list that nerve has yet to answer, once it holds them. */
let held: Call[];
let holding: boolean;
beforeEach(async () => {
  vi.useFakeTimers();
  tab = await issueStoreTab();
  root = tab.app.issue;
  binding.app = tab.app;
  nerve = new FakeIssueLists([listIssue("x", 1000), listIssue("y", 2000), listIssue("z", 3000)]);
  held = [];
  holding = false;
  tab.nerve.respond = (call) => {
    if (call.method !== "GET" || !call.path.endsWith("/issues")) return;
    if (holding) held.push(call);
    else nerve.answer(call);
  };
});
afterEach(() => {
  tab.app.dispose();
  vi.useRealTimers();
});

/** Reads the n-th list of each store: of another cycle or module, or with another page size, as another layout has. */
const STORES: Record<string, (n: number) => Promise<unknown>> = {
  "the project page": (n) =>
    root.projectIssues.fetchIssues("ws", "A", { limit: 10 + n, query: { order_by: "sort_order" } }),
  "a cycle's page": (n) => root.cycleIssues.fetchIssues("ws", { projectID: "A", entityID: `c-${n}` }, { limit: 10 }),
  "a module's page": (n) => root.moduleIssues.fetchIssues("ws", { projectID: "A", entityID: `m-${n}` }, { limit: 10 }),
  "a view's page": (n) => root.projectViewIssues.fetchIssues("ws", "A", "view", { limit: 10 + n }),
  "the archive": (n) => root.archivedIssues.fetchIssues("ws", "A", { limit: 10 + n }),
  "a person's page": (n) => root.profileIssues.fetchIssues("ws", "u", { limit: 10 + n }, "assigned"),
  "a workspace's view's page": (n) => root.globalIssues.fetchIssues("ws", "all-issues", { limit: 10 + n }),
  "the card of the cycle in progress": (n) =>
    root.cyclePriorityIssues.select("ws", { projectID: "A", cycleID: `c-${n}` }).fetchFirst(),
};
/** The list of the project page with a page size of its own, in use from now on. */
const opened = (n: number): IssueListBinding => {
  void STORES["the project page"]!(n).catch(() => {});
  return root.projectIssues.currentList!;
};
/** That list once nerve has answered it. */
async function read(n: number): Promise<IssueListBinding> {
  const list = opened(n);
  await until(() => list.value !== undefined && !list.loader(), `list ${n}`);
  return list;
}
const shown = (list: IssueListBinding) => list.group()?.rows.map((row) => row.id);

describe.each(Object.entries(STORES))("%s", (_, open) => {
  it("keeps the list in use and the two before it", async () => {
    const made: IssueListBinding[] = [];
    for (const n of [1, 2, 3, 4, 5]) {
      const before = new Set(root.registeredLists);
      // oxlint-disable-next-line no-await-in-loop
      await open(n);
      made.push(...[...root.registeredLists].filter((list) => !before.has(list)));
    }
    expect(made).toHaveLength(5);
    expect([...root.registeredLists]).toHaveLength(3);
    for (const [at, list] of made.entries()) expect(root.registeredLists.has(list), `list ${at + 1}`).toBe(at >= 2);
  });
});

it("lets go the list used the longest ago, not the first one made", async () => {
  const [first, second, third] = [await read(1), await read(2), await read(3)];
  expect(await read(1), "used again").toBe(first);
  const fourth = await read(4);
  expect(root.registeredLists).toEqual(new Set([first, third, fourth]));
  expect(await read(2), "a list let go is made anew").not.toBe(second);
});

describe("a list let go", () => {
  it("has no write counted into it, as those kept have", async () => {
    const lists = [await read(1), await read(2), await read(3), await read(4)];
    const sent = await requestedIssue(tab.nerve, () => root.writes.archiveIssue("y", root.scope("ws", "A")), [
      "POST",
      "/api/v0/issues/y/archive",
    ]);
    const at = "2026-10-29T00:00:00Z";
    sent.call.answer(json(200, { ...issueDetailOf("y"), sort_order: 2000, archived_at: at, updated_at: at }));
    await sent.promise;
    expect(lists.map(shown)).toEqual([
      ["x", "y", "z"],
      ["x", "z"],
      ["x", "z"],
      ["x", "z"],
    ]);
    expect(lists.map((list) => list.total)).toEqual([3, 2, 2, 2]);
  });

  it("is not being read any more: what nerve answers its read brings nothing into it", async () => {
    holding = true;
    const reading = track(STORES["the project page"]!(1));
    const list = root.projectIssues.currentList!;
    await until(() => held.length === 1, "its read");
    expect(list.loader()).toBe("init-loader");
    for (const n of [2, 3, 4]) opened(n);
    expect(list.loader()).toBeUndefined();
    nerve.answer(held[0]!);
    await until(() => reading.settled, "the end of the read");
    expect([reading.error, reading.value, list.value]).toEqual([undefined, undefined, undefined]);
    await vi.advanceTimersByTimeAsync(100);
    expect(held, "nothing more is asked for it").toHaveLength(4);
  });

  it("asks for no more pages, neither of what it reads again nor after it", async () => {
    nerve = new FakeIssueLists(
      Array.from({ length: 5 }, (_, n) => listIssue(`i-${n}`, n)),
      2
    );
    const list = await read(1);
    await list.fetchNext();
    expect(shown(list)).toHaveLength(4);
    holding = true;
    void list.fetchFirst();
    void list.fetchNext();
    await until(() => held.length === 1, "its first page again");
    for (const n of [2, 3, 4]) opened(n);
    nerve.answer(held[0]!);
    await vi.advanceTimersByTimeAsync(100);
    expect(held.map(({ query }) => [query.limit, query.cursor])).toEqual(
      [11, 12, 13, 14].map((n) => [`${n}`, undefined])
    );
    expect(shown(list), "what it showed").toHaveLength(4);
  });

  it("still tells where a work item dropped on it goes, once the drop has its turn", async () => {
    const list = await read(1);
    const first = await requestedIssue(
      tab.nerve,
      () => root.projectIssues.updateIssue("ws", "A", "x", { name: "x2" }),
      ["PATCH", "/api/v0/issues/x"]
    );
    // between y and z, while an earlier change of x is still out
    const dropped = track(
      root.projectIssues.dropIssue("ws", "A", "x", () => ({}), { group: "", beforeId: "z", afterId: "y" })
    );
    for (const n of [2, 3, 4]) opened(n);
    expect(root.registeredLists.has(list)).toBe(false);
    first.call.answer(json(200, { ...issueDetailOf("x"), sort_order: 1000, name: "x2" }));
    const patches = () => tab.nerve.to("/api/v0/issues/x").filter((call) => call.method === "PATCH");
    await until(() => patches().length === 2, "the drop");
    expect(patches()[1]!.body).toEqual({ sort_order: 2500 });
    const after = { ...issueDetailOf("x"), sort_order: 2500, updated_at: "2026-10-30T00:00:00Z" };
    patches()[1]!.answer(json(200, after));
    await until(() => dropped.settled, "the drop's confirmation");
    expect(dropped.error).toBeUndefined();
    expect(shown(root.projectIssues.currentList!)).toEqual(["y", "x", "z"]);
    expect(shown(list)).toEqual(["x", "y", "z"]);
  });

  it("is left alone by a drop on it that nerve confirms since, which every list kept has", async () => {
    const list = await read(1);
    const kept = await read(2);
    await read(1);
    const drop = await requestedIssue(
      tab.nerve,
      () => root.projectIssues.dropIssue("ws", "A", "x", () => ({}), { group: "", beforeId: "z", afterId: "y" }),
      ["PATCH", "/api/v0/issues/x"]
    );
    await read(2);
    await read(3);
    await read(4);
    expect([root.registeredLists.has(list), root.registeredLists.has(kept)]).toEqual([false, true]);
    drop.call.answer(json(200, { ...issueDetailOf("x"), sort_order: 2500, updated_at: "2026-10-30T00:00:00Z" }));
    await drop.promise;
    expect([shown(list), shown(kept)]).toEqual([
      ["x", "y", "z"],
      ["y", "x", "z"],
    ]);
  });
});
