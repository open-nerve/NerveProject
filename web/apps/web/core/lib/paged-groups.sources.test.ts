/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { expect, test } from "vitest";
import { confirmGroups, decodePage, mergePages } from "./paged-groups";
import { listContext, listIssue, listRow, pageMeta } from "@/store/issue/fake-issues";
import { counterSupersedes, heldCounterSources, type CounterEvidence } from "./paged-groups.evidence";

const context = listContext({ group_by: "state_id" });
const x = listIssue("x", 20, { state_id: "B", updated_at: "2026-10-29T00:00:00Z" });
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

test("W1 wholeAlreadyCountsCreateOutsideWindowDoesNotGuessAnotherIncrement", () => {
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

test("W1 beforeDispatchHeldWholeKeepsKnownOffscreenMoveExactWithoutStale", () => {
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

test("W1 partialNewSourceKeepsItsCounterWhileOldSharedSourceUsesFrozenBefore", () => {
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

test("W1 allocatedSourceBelowHeldIDIsNotProofThatItsAnswerWasHeld", () => {
  const raw = whole(4);
  const result = confirmGroups(raw, { id: "x", beforeSnapshot: { kind: "absent" }, after: x }, context, new Set([5]));
  expect([result.value.total, result.value.groups.get("B")?.total]).toEqual([10, 5]);
  expect(result.value.groups.get("B")?.stale).toBe(true);
});

test("W1 wholeReplacementRetiresPartialSourcesAndTheirConfirmedFacts", () => {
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

test("strictNewerWholePreservesMembershipAndAllLaneCounters", () => {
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

test("strictNewerWholeSupersedesTheChangeForGroupsThatDoNotHoldItsRowToo", () => {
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
  const before = { ...x, updated_at: "2026-10-28T00:00:00Z" };
  const change = { id: "x", beforeSnapshot: { kind: "known" as const, issue: before }, after: { ...x, state_id: "A" } };
  expect(confirmGroups(raw, change, context, new Set([raw.read.sourceID]))).toEqual({ value: raw, verifyIds: [] });
});

test("eachReadIsLookedThroughForALaterVersionByItself", () => {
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

test("strictNewerPartialPreservesItsRowsWithoutClaimingUnansweredCounters", () => {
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
