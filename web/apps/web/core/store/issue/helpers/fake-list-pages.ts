/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, vi } from "vitest";
import type { Issue } from "@nerve/api-client";
import type { ProjectIssueQuery } from "@/lib/issue-list/queries";
import { json, type Call } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { FakeIssueLists } from "../fake-issue-lists";
import { issueDetailOf, listIssue, requestedIssue } from "../fake-issues";
import { changedElsewhere, issueStoreTab } from "../fake-issue-tab";
import { IssueListBinding } from "./issue-list-binding";

// A project's list of work items and nerve's (FakeIssueLists), for the tests of its pages: the list's requests are
// answered at once, or held until the test answers each.

export const LIST = "/api/v0/projects/A/issues";

export let tab: Awaited<ReturnType<typeof issueStoreTab>>;

export let nerve: FakeIssueLists;

/** The list's requests nerve has not answered; the rest it answers at once, once held is off. */
export let held: Call[];

export let holding: boolean;

beforeEach(async () => {
  vi.useFakeTimers();
  tab = await issueStoreTab();
  held = [];
  letGo();
  tab.nerve.respond = (call) => {
    if (call.method !== "GET" || call.path !== LIST) return;
    if (holding) held.push(call);
    else nerve.answer(call);
  };
});

afterEach(() => {
  tab.app.dispose();
});

/** nerve's list of the names, in their order. */
export const listed = (names: string) => new FakeIssueLists([...names].map((id, n) => listIssue(id, n * 10)));

/** The IDs of a list too long for letters, in their order. */
export const nth = (n: number) => String(n).padStart(3, "0");

/** nerve's list of so many work items of each state: a1, a2 and on of A; most is the most it gives in a page. */
export const states = (counts: Record<string, number>, most?: number) =>
  new FakeIssueLists(
    Object.entries(counts).flatMap(([state_id, count]) =>
      Array.from({ length: count }, (_, n) => listIssue(`${state_id.toLowerCase()}${n + 1}`, n * 10, { state_id }))
    ),
    most
  );

export const bound = (query: ProjectIssueQuery = {}) =>
  new IssueListBinding(tab.app.issue, {
    scope: "project",
    ...tab.app.issue.scope("ws", "A"),
    query: { order_by: "sort_order", limit: 2, ...query },
  });

export const shown = (list: IssueListBinding, group = "") =>
  list
    .group(group)
    ?.rows.map((row) => row.id)
    .join("");

/** nerve holds the work item so by now; nobody has told the tab. */
export const changed = (id: string, key: number, fields: Partial<Issue> = {}) =>
  nerve.set(listIssue(id, key, { ...fields, updated_at: "2026-10-29T00:00:00Z" }));

/** Someone else has moved the work item, of that place, a little within its group: the group is to be read again. */
export const nudged = (id: string, key: number, fields: Partial<Issue> = {}) => {
  const now = listIssue(id, key + 1, { ...fields, updated_at: "2026-10-29T00:00:00Z" });
  nerve.set(now);
  changedElsewhere(tab, now);
};

/** The user moves the work item, of that place, to the state, and nerve has it there; gives what brings him the answer. */
export const movingByUser = async (id: string, key: number, state_id: string) => {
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
export const movedByUser = async (...move: Parameters<typeof movingByUser>) => (await movingByUser(...move))();

/** The n-th request held, once it is sent. */
export const request = async (n: number) => {
  await until(() => held.length >= n, `request ${n} for the list`);
  return held[n - 1]!;
};

/** Time for whatever would be sent by itself. */
export const quiet = () => vi.advanceTimersByTimeAsync(100);
/** nerve's list of the project's work items is this from now on. */
export function serve(lists: FakeIssueLists) {
  nerve = lists;
}
/** The list's requests are held from now on, for the test to answer. */
export function hold() {
  holding = true;
}
/** They are answered at once again. */
export function letGo() {
  holding = false;
}
