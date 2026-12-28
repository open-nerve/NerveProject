/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Issue } from "@nerve/api-client";
import { describe, expect, it, test } from "vitest";
import { decodePage, mergePages, type PageAnswer, type PagedGroups } from "./paged-groups";
import { confirmGroups, type ConfirmedIssueChange } from "./paged-groups.changes";
import { groupAt } from "./paged-groups.counters";
import { listContext, listIssue, listRow, pageMeta } from "@/store/issue/fake-issues";
import { counterSupersedes, heldCounterSources, type CounterEvidence } from "./paged-groups.evidence";
import { replayGroups } from "./paged-groups.replay";

const context = listContext({ group_by: "state_id" });
const x = listIssue("x", 20, { state_id: "B", updated_at: "2026-10-29T00:00:00Z" });
const change = (before: Issue, after: Issue | null): ConfirmedIssueChange => ({
  id: before.id,
  beforeSnapshot: { kind: "known", issue: before },
  after,
});
const whole = (sourceID: number) =>
  decodePage(
    {
      total: 10,
      groups: [
        { key: "A", total: 5, data: [listIssue("a", 10, { state_id: "A" })], next_cursor: "A-next" },
        { key: "B", total: 5, data: [listIssue("b", 10, { state_id: "B" })], next_cursor: "B-next" },
      ],
    },
    { ...pageMeta(), sourceID },
    context
  );

test("a read of the whole list that came after a creation was sent, and does not reach its place, may count it already: its group is to be read again, and no count is guessed", () => {
  const raw = whole(2);
  const copy = structuredClone(raw);
  const result = confirmGroups(raw, { id: "x", beforeSnapshot: { kind: "absent" }, after: x }, context, new Set([1]));
  expect([result.value.total, result.value.groups.get("A")?.total, result.value.groups.get("B")?.total]).toEqual([
    10, 5, 5,
  ]);
  expect(result.value.groups.get("A")?.stale).toBe(false);
  expect(result.value.groups.get("B")?.stale).toBe(true);
  expect(raw).toEqual(copy);
});

test("a read that the list had before the change was sent counts the work item where it was: its move out of sight is counted exactly, with nothing to be read again", () => {
  const raw = whole(7);
  const result = confirmGroups(
    raw,
    {
      id: "x",
      beforeSnapshot: { kind: "known", issue: { ...x, state_id: "A", updated_at: "2026-10-28T00:00:00Z" } },
      after: x,
    },
    context,
    new Set([7])
  );
  expect([result.value.total, result.value.groups.get("A")?.total, result.value.groups.get("B")?.total]).toEqual([
    10, 4, 6,
  ]);
  expect([...result.value.groups.values()].every((group) => !group.stale)).toBe(true);
});

test("a group's page that came after a creation was sent keeps nerve's count and is to be read again; the list's count, which it had before, takes the work item in", () => {
  const held = whole(3);
  const raw = decodePage(
    { total: 6, data: [listIssue("tail", 10, { state_id: "B" })], next_cursor: "next" },
    { ...pageMeta({ group: "B" }), sourceID: 4 },
    context
  );
  const result = confirmGroups(
    mergePages(held, raw, context),
    { id: "x", beforeSnapshot: { kind: "absent" }, after: x },
    context,
    new Set([3])
  );
  expect([result.value.total, result.value.groups.get("A")?.total, result.value.groups.get("B")?.total]).toEqual([
    11, 5, 6,
  ]);
  expect(result.value.groups.get("B")?.stale).toBe(true);
});

test("a read asked for before another that the list had is not taken to have been there itself", () => {
  const raw = whole(4);
  const result = confirmGroups(raw, { id: "x", beforeSnapshot: { kind: "absent" }, after: x }, context, new Set([5]));
  expect([result.value.total, result.value.groups.get("B")?.total]).toEqual([10, 5]);
  expect(result.value.groups.get("B")?.stale).toBe(true);
});

test("a read of the whole list takes the place of its groups' pages, and of all that was confirmed on them", () => {
  const partial = decodePage(
    { total: 6, data: [listIssue("tail", 10, { state_id: "B" })], next_cursor: "next" },
    { ...pageMeta({ group: "B" }), sourceID: 4 },
    context
  );
  const mixed = mergePages(whole(3), partial, context);
  expect(heldCounterSources(mixed)).toEqual(new Set([3, 4]));
  const old = confirmGroups(
    mixed,
    { id: "x", beforeSnapshot: { kind: "absent" }, after: x },
    context,
    new Set([3, 4])
  ).value;
  const replaced = mergePages(old, whole(5), context);
  expect(heldCounterSources(replaced)).toEqual(new Set([5]));
  const result = confirmGroups(
    replaced,
    { id: "x", beforeSnapshot: { kind: "absent" }, after: x },
    context,
    new Set([3, 4])
  );
  expect([result.value.total, result.value.groups.get("B")?.total]).toEqual([10, 5]);
  expect(result.value.groups.get("B")?.stale).toBe(true);
});

test("a read of the whole list that has a later version than the change's stays as nerve gave it, the lanes' counts too", () => {
  const ctx = listContext({ group_by: "label_id", sub_group_by: "assignee_id" });
  const latest = { ...x, sort_order: 30, label_ids: ["new"], assignee_ids: ["U"], updated_at: "2026-10-30T00:00:00Z" };
  const raw = decodePage(
    {
      total: 1,
      subgroup_totals: [{ key: "U", total: 1 }],
      groups: [{ key: "new", total: 1, subgroups: [{ key: "U", total: 1, data: [latest], next_cursor: null }] }],
    },
    pageMeta(),
    ctx
  );
  const result = confirmGroups(
    raw,
    { id: "x", beforeSnapshot: { kind: "unknown" }, after: { ...x, label_ids: ["old"], assignee_ids: ["V"] } },
    ctx
  );
  expect(result.value.total).toBe(1);
  expect(result.value.subgroupTotals).toEqual(raw.subgroupTotals);
  expect(result.value.groups).toEqual(raw.groups);
  expect(result.verifyIds).toEqual([]);
});

test("a later version in one group of a read of the whole list answers for its other groups too", () => {
  const latest = { ...x, sort_order: 5, updated_at: "2026-10-30T00:00:00Z" };
  const raw = decodePage(
    {
      total: 10,
      groups: [
        { key: "A", total: 5, data: [listIssue("a", 10, { state_id: "A" })], next_cursor: "A-next" },
        { key: "B", total: 5, data: [latest], next_cursor: "B-next" },
      ],
    },
    pageMeta(),
    context
  );
  const older = change({ ...x, updated_at: "2026-10-28T00:00:00Z" }, { ...x, state_id: "A" });
  expect(confirmGroups(raw, older, context, new Set([raw.read.sourceID]))).toEqual({ value: raw, verifyIds: [] });
});

test("a read answers for a change by the later version that it has itself, not by another read's", () => {
  const source = (sourceID: number, version?: string): CounterEvidence => ({
    sourceID,
    held: { rows: [], complete: false },
    read: {
      whole: true,
      parts: [
        {
          part: { group: "B" },
          rows: version ? [listRow("x", 20, version)] : [],
          range: { lower: null, upper: null, complete: false },
        },
      ],
    },
    confirmed: new Map(),
  });
  const [later, same, without] = [source(1, "2026-10-30T00:00:00Z"), source(2, x.updated_at), source(3)];
  const supersedes = counterSupersedes({ id: "x", beforeSnapshot: { kind: "unknown" }, after: x });
  expect([later, same, without, later].map(supersedes)).toEqual([true, false, false, true]);
});

test("a group's page that has a later version than the change's stays as nerve gave it, and answers for no other group: the one the work item may have been in is to be read again", () => {
  const initial = whole(30);
  const latest = { ...x, sort_order: 30, updated_at: "2026-10-30T00:00:00Z" };
  const answer = decodePage(
    { total: 7, data: [latest], next_cursor: null },
    { ...pageMeta({ group: "B" }), sourceID: 31 },
    context
  );
  const merged = mergePages(initial, answer, context);
  const result = confirmGroups(
    merged,
    { id: "x", beforeSnapshot: { kind: "unknown" }, after: x },
    context,
    new Set([30])
  );
  expect(result.value.total).toBe(10);
  expect(result.value.groups.get("B")).toEqual(merged.groups.get("B"));
  expect(result.value.groups.get("A")?.total).toBe(5);
  expect(result.value.groups.get("A")?.stale).toBe(true);
  expect(result.verifyIds).toEqual([]);
});

test("a work item that nerve counted is counted out as it is deleted, though the change before did not tell whether it stayed", () => {
  const mentions = listContext({ mention_id: ["me"] });
  const edited = { ...x, sort_order: 5, updated_at: "2026-10-30T00:00:00Z" };
  const page = decodePage({ total: 2, data: [x], next_cursor: "more" }, pageMeta(), mentions);
  const unsure = confirmGroups(page, change(x, edited), mentions, heldCounterSources(page)).value;
  expect([unsure.total, groupAt(unsure, { group: "" })?.stale]).toEqual([2, true]);
  expect(confirmGroups(unsure, change(edited, null), mentions, heldCounterSources(unsure)).value.total).toBe(1);
});

test("a group counted down to none stays at none and is to be read again, as the user moves out of it work items that others had put there", () => {
  const inB = (id: string) => listIssue(id, 30, { state_id: "B" });
  const page = { total: 1, data: [inB("b1")], next_cursor: "B-next" };
  let value: PagedGroups = decodePage({ total: 1, groups: [{ key: "B", ...page }] }, pageMeta(), context);
  for (const id of ["b1", "came1", "came2"]) {
    const out = change(inB(id), { ...inB(id), state_id: "C", updated_at: "2026-10-30T00:00:00Z" });
    value = confirmGroups(value, out, context, heldCounterSources(value)).value;
  }
  const { total, stale } = groupAt(value, { group: "B" })!;
  expect([total, stale, groupAt(value, { group: "C" })?.total]).toEqual([0, true, 3]);
});

describe("a work item changed while a page is out, which does not tell whether nerve had made the change by then", () => {
  const one = (id: string, key: number, state_id: string, version = 0): Issue =>
    listIssue(id, key, { state_id, updated_at: `2026-10-29T00:00:0${version}Z` });
  const [b1, b2] = [one("b1", 6, "B"), one("b2", 8, "B")];
  const opened = (inA: Issue[], inB: Issue[]): PagedGroups =>
    decodePage(
      {
        total: inA.length + inB.length + 1,
        groups: [
          { key: "A", total: inA.length, data: inA, next_cursor: null },
          { key: "B", total: inB.length + 1, data: inB, next_cursor: "B-next" },
        ],
      },
      pageMeta(),
      context
    );
  const nextOfB = (total: number, next_cursor: string | null = null): PageAnswer =>
    decodePage({ total, data: [b2], next_cursor }, pageMeta({ group: "B" }, { id: "b1", key: 6 }), context);
  const confirmed = (value: PagedGroups, ...changes: ConfirmedIssueChange[]): PagedGroups =>
    changes.reduce((sofar, made) => confirmGroups(sofar, made, context, heldCounterSources(sofar)).value, value);
  /** The value once the changes are confirmed on it and the page is in after them. */
  const taken = (value: PagedGroups, page: PageAnswer, ...changes: ConfirmedIssueChange[]): PagedGroups =>
    changes.reduce(
      (sofar, made) => replayGroups(sofar, made, page, context).value,
      mergePages(confirmed(value, ...changes), page, context)
    );
  const shown = (value: PagedGroups) => {
    const { total, rows, stale } = groupAt(value, { group: "B" })!;
    return [total, rows.map(({ id }) => id).join(" "), stale];
  };
  const inA = one("x", 4, "A");

  it.each([
    ["before it", 2],
    ["after it", 3],
  ])("is not counted out of the group it had come to, where nerve counted %s", (_, counted) => {
    const inB = one("x", 4, "B", 1);
    const value = taken(opened([inA], [b1]), nextOfB(counted), change(inA, inB));
    expect(shown(value)).toEqual([counted, "x b1 b2", true]);
    const emptied = confirmed(value, change(b1, null), change(b2, null), change(inB, one("x", 4, "C", 2)));
    expect(shown(emptied), "as nerve counted, but for the two, until it is read again").toEqual([
      counted - 2,
      "",
      true,
    ]);
    expect(groupAt(emptied, { group: "C" })?.total).toBe(1);
  });

  it.each([
    ["before it", 3],
    ["after it", 4],
  ])("nor where its change was sent before the page and confirmed after, nerve having counted %s", (_, counted) => {
    const inB = one("x", 4, "B", 1);
    const value = opened([inA], [b1]);
    const both = mergePages(value, nextOfB(counted, "B-more"), context);
    const late = confirmGroups(both, change(inA, inB), context, heldCounterSources(value)).value;
    expect(shown(late)).toEqual([counted, "x b1 b2", true]);
    expect(shown(confirmed(late, change(inB, one("x", 4, "C", 2))))).toEqual([counted, "b1 b2", true]);
  });

  it("nor out of the count of a column of lanes, which a read of its cell does not bring again", () => {
    const lanes = listContext({ group_by: "state_id", sub_group_by: "priority" });
    const [mine, theirs] = [one("x", 9, "B", 1), { total: 2, data: [b1], next_cursor: "more" }];
    const group = { key: "B", total: 2, subgroups: [{ key: "none", ...theirs }] };
    const whole2 = decodePage(
      { total: 2, subgroup_totals: [{ key: "none", total: 2 }], groups: [group] },
      pageMeta(),
      lanes
    );
    const made: ConfirmedIssueChange = { id: "x", beforeSnapshot: { kind: "absent" }, after: mine };
    const late = confirmGroups(whole2, made, lanes).value;
    const cell = decodePage({ ...theirs, total: 3 }, pageMeta({ group: "B", subgroup: "none" }), lanes);
    const again = mergePages(late, cell, lanes);
    const gone = confirmGroups(again, change(mine, null), lanes, heldCounterSources(again)).value;
    expect([gone.total, gone.subgroupTotals?.get("none"), gone.groups.get("B")?.total]).toEqual([2, 2, 2]);
    expect(groupAt(gone, { group: "B", subgroup: "none" })?.total).toBe(2);
  });

  it("nor where nobody knows what it was before the change", () => {
    const inB = one("x", 4, "B", 1);
    const arrived = confirmed(opened([], [b1]), { id: "x", beforeSnapshot: { kind: "unknown" }, after: inB });
    expect(shown(arrived)).toEqual([2, "b1", true]);
    expect(shown(confirmed(arrived, change(inB, one("x", 4, "C", 2))))).toEqual([2, "b1", true]);
  });

  it("is counted out of the group it was in before the change and after: nerve has counted it either way", () => {
    const [was, is] = [one("x", 4, "B"), one("x", 2, "B", 1)];
    const value = taken(opened([], [was, b1]), nextOfB(3), change(was, is));
    expect(shown(value)).toEqual([3, "x b1 b2", true]);
    expect(shown(confirmed(value, change(is, null)))).toEqual([2, "b1 b2", true]);
  });

  it("is counted again from a later change on that the page does tell of", () => {
    const [inB, reordered, inC] = [one("x", 4, "B", 1), one("x", 7, "B", 2), one("x", 7, "C", 3)];
    const value = taken(opened([inA], [b1]), nextOfB(2), change(inA, inB), change(reordered, inC));
    expect(shown(value)).toEqual([2, "b1 b2", true]);
    expect(shown(confirmed(value, change(inC, one("x", 7, "B", 4))))).toEqual([3, "b1 x b2", true]);
  });

  it("is shown where a later change has put it, and is counted out by none all the same", () => {
    const [last, first] = [one("x", 40, "B", 1), one("x", 2, "B", 2)];
    const again = decodePage({ total: 2, data: [b1], next_cursor: "B-next" }, pageMeta({ group: "B" }), context);
    const value = taken(opened([inA], [b1]), again, change(inA, last), change(last, first));
    expect(shown(value)).toEqual([2, "x b1", true]);
    expect(shown(confirmed(value, change(first, one("x", 2, "C", 3))))).toEqual([2, "b1", true]);
  });
});

/** How many the list says it has, and whether anything of it is to be read again. */
const says = ({ total, stale, groups }: PagedGroups) => [
  total,
  !!stale || [...groups.values()].some((group) => group.stale),
];
describe("how many a list has whose groups share work items, one changed while the page of a group is out", () => {
  const labels = listContext({ group_by: "label_id" });
  const of = (id: string, key: number, label_ids: string[], changes: Partial<Issue> = {}) =>
    listIssue(id, key, { label_ids, ...changes });
  const [l1, l2, m] = [of("l1", 2, ["L"]), of("l2", 4, ["L", "M"]), of("m", 3, ["M"])];
  const at = "2026-10-30T00:00:00Z";
  const opened = decodePage(
    {
      total: 3,
      groups: [
        { key: "L", total: 2, data: [l1], next_cursor: "L-next" },
        { key: "M", total: 2, data: [m, l2], next_cursor: null },
      ],
    },
    pageMeta(),
    labels
  );
  /** The list once the change is confirmed and the page is in after it; what it then says of itself, and what of L. */
  function taken(made: ConfirmedIssueChange, page: PageAnswer) {
    const confirmed = confirmGroups(opened, made, labels, heldCounterSources(opened)).value;
    const { value } = replayGroups(mergePages(confirmed, page, labels), made, page, labels);
    return [
      value.total,
      !!value.stale,
      groupAt(value, { group: "L" })
        ?.rows.map(({ id }) => id)
        .join(" "),
    ];
  }
  const nextOfL = (list_total: number) =>
    decodePage(
      { total: 2, list_total, data: [l2], next_cursor: null },
      pageMeta({ group: "L" }, { id: "l1", key: 2 }),
      labels
    );

  it.each([
    ["before", 3],
    ["after", 4],
  ])("is nerve's, to be read again: it counted %s one had come to another group", (_, counted) => {
    const come: ConfirmedIssueChange = { id: "new", beforeSnapshot: { kind: "absent" }, after: of("new", 9, ["M"]) };
    expect(taken(come, nextOfL(counted))).toEqual([counted, true, "l1 l2"]);
  });

  it("is nerve's and no more, where the change has left it in the list", () => {
    expect(taken(change(m, { ...m, label_ids: ["N"], updated_at: at }), nextOfL(3))).toEqual([3, false, "l1 l2"]);
  });

  describe("and the page of another too, asked for with it", () => {
    const [n, both] = [of("n", 5, ["M"]), of("n", 5, ["L", "M"])];
    const page = (group: string, total: number, rows: Issue[], list_total: number): PageAnswer => {
      const last = group === "L" ? l1 : m;
      return decodePage(
        { total, list_total, data: rows, next_cursor: null },
        { ...pageMeta({ group }, { id: last.id, key: last.sort_order }), askedAfter: 1 },
        labels
      );
    };
    /** The list: a work item of each group is read, the pages with the rest of them are yet to be. */
    const whole2 = decodePage(
      {
        total: 4,
        groups: [
          { key: "L", total: 3, data: [l1], next_cursor: "L-next" },
          { key: "M", total: 3, data: [m], next_cursor: "M-next" },
        ],
      },
      { ...pageMeta(), sourceID: 1 },
      labels
    );
    const archived = (issue: Issue): ConfirmedIssueChange =>
      change(issue, { ...issue, archived_at: at, updated_at: at });

    it.each([4, 5])("is nerve's where both say the same, to be read again where one says %s", (counted) => {
      const first = mergePages(whole2, page("L", 2, [l2], counted), labels);
      expect(says(first)).toEqual([counted, false]);
      expect(says(mergePages(first, page("M", 3, [l2, n], 4), labels))).toEqual([4, counted !== 4]);
    });

    it("is to be read again once a change that was out all along is confirmed, though both say the same", () => {
      // counted for L after it had gone and someone else's had come, for M before either
      const first = mergePages(whole2, page("L", 2, [l2], 4), labels);
      const second = mergePages(first, page("M", 3, [l2, n], 4), labels);
      expect(says(second)).toEqual([4, false]);
      const { value } = confirmGroups(second, archived(n), labels, heldCounterSources(whole2));
      expect(says(value)[1]).toBe(true);
      // one made of what both have left is counted
      const later = confirmGroups(second, archived(n), labels, heldCounterSources(second)).value;
      expect(says(later)).toEqual([3, false]);
    });

    it("is not to be read again for a change that leaves the work item in the list, confirmed between them or after", () => {
      const renamed = change(l2, { ...l2, name: "Another name", updated_at: at });
      const [first, answer] = [mergePages(whole2, page("L", 2, [l2], 4), labels), page("M", 3, [l2, n], 4)];
      const sources = heldCounterSources(whole2);
      const after = confirmGroups(mergePages(first, answer, labels), renamed, labels, sources).value;
      expect(says(after)).toEqual([4, false]);
      const between = mergePages(confirmGroups(first, renamed, labels, sources).value, answer, labels);
      expect(says(replayGroups(between, renamed, answer, labels).value)).toEqual([4, false]);
    });

    it("is to be read again where a change is confirmed between them that both were counted before", () => {
      const first = mergePages(whole2, page("L", 3, [l2, both], 5), labels);
      const made = archived(both);
      const confirmed = confirmGroups(first, made, labels, heldCounterSources(whole2)).value;
      expect(says(confirmed)).toEqual([4, false]);
      const answer = page("M", 3, [l2, both], 4);
      const { value } = replayGroups(mergePages(confirmed, answer, labels), made, answer, labels);
      expect(says(value)[1]).toBe(true);
    });
  });

  it("is to be read again where nobody knows what has gone: all of the group does not tell of the others", () => {
    const gone: ConfirmedIssueChange = { id: "gone", beforeSnapshot: { kind: "unknown" }, after: null };
    const all = decodePage(
      { total: 2, list_total: 3, data: [l1, l2], next_cursor: null },
      pageMeta({ group: "L" }),
      labels
    );
    expect(taken(gone, all)).toEqual([3, true, "l1 l2"]);
  });
});
