/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// A list's next value is made of the one before: what a write, a page or a mark leaves as it was is the same object in
// both, so that each costs what it changes and not the whole list, and what the values share cannot be written.
import { describe, expect, it } from "vitest";
import type { Issue } from "@nerve/api-client";
import { FakeIssueLists } from "@/store/issue/fake-issue-lists";
import { listContext, listIssue, pageMeta } from "@/store/issue/fake-issues";
import { decodePage, markStale, mergePages, type PagedGroups } from "./paged-groups";
import { confirmGroups } from "./paged-groups.changes";
import type { PagePart } from "./paged-groups.refs";

const COLUMNS = ["A", "B", "C"];
const LANES = ["high", "low"] as const;
const BOARD = { group_by: "state_id", sub_group_by: "priority", order_by: "sort_order" } as const;
const context = listContext(BOARD);
/** Three work items a cell, of which a page of the board has two. */
const issues = COLUMNS.flatMap((state_id) =>
  LANES.flatMap((priority) =>
    [1, 2, 3].map((key) => listIssue(`${state_id}-${priority}-${key}`, key, { state_id, priority }))
  )
);
const nerve = new FakeIssueLists(issues, 2);
const board = () => decodePage(nerve.page(BOARD), { ...pageMeta(), sourceID: 1 }, context);
const cell = (value: PagedGroups, { group, subgroup }: PagePart) => value.groups.get(group)!.subgroups!.get(subgroup!)!;
const at = (group: string, subgroup: string): PagePart => ({ group, subgroup });
const FROM = at("A", "high");
const TO = at("B", "high");

/** The board after nerve confirms a work item of A's high lane, the first by default, in B's, or where the fields say. */
function moved(value: PagedGroups, id = "A-high-1", to: Partial<Issue> = { state_id: "B" }): PagedGroups {
  const issue = issues.find((one) => one.id === id)!;
  const after: Issue = { ...issue, ...to, updated_at: "2026-10-29T00:00:00Z" };
  const change = { id: issue.id, beforeSnapshot: { kind: "known" as const, issue }, after };
  return confirmGroups(value, change, context, new Set([1])).value;
}
const shown = (value: PagedGroups, part: PagePart) => cell(value, part).rows.map((row) => row.id);
const lanes = (value: PagedGroups) => Object.fromEntries(value.subgroupTotals!);
const evidence = (value: PagedGroups) => [...value.counterEvidence!.values()];
/** How many writes each counter knows of since its source was read; the same of all of them. */
const known = (value: PagedGroups) => new Set(evidence(value).map(({ confirmed }) => confirmed.size));
const reads = (value: PagedGroups) => new Set(evidence(value).map(({ read }) => read));
/** Every row the counters know of, once for each object there is of it. */
const rows = (value: PagedGroups) =>
  new Set(evidence(value).flatMap(({ held, read }) => held.rows.concat(read!.parts.flatMap((part) => part.rows))));
const frozen = (one: unknown): boolean =>
  one === null || typeof one !== "object" || (Object.isFrozen(one) && Object.values(one).every(frozen));

describe("what a change leaves as it was", () => {
  it("a write's: every cell but the two it moves the work item between, and their other rows", () => {
    const value = board();
    const before = structuredClone(value);
    const next = moved(value);
    expect([shown(next, FROM), shown(next, TO)]).toEqual([["A-high-2"], ["A-high-1", "B-high-1", "B-high-2"]]);
    expect(next.groups.get("C")).toBe(value.groups.get("C"));
    for (const part of [at("A", "low"), at("B", "low")]) expect(cell(next, part)).toBe(cell(value, part));
    expect(cell(next, FROM).rows[0]).toBe(cell(value, FROM).rows[1]);
    expect(value, "the value before").toEqual(before);
  });

  it("a write's from one lane to another: how many each lane held", () => {
    const value = board();
    const before = structuredClone(value);
    expect(lanes(moved(value, "A-high-1", { priority: "low" }))).toEqual({ high: 8, low: 10 });
    expect(lanes(value)).toEqual({ high: 9, low: 9 });
    expect(value, "the value before").toEqual(before);
  });

  it("a second write's: all that the counters know since the first", () => {
    const once = moved(board());
    const before = structuredClone(once);
    const twice = moved(once, "A-high-2");
    expect([known(once), known(twice)]).toEqual([new Set([1]), new Set([2])]);
    expect(once, "the value before").toEqual(before);
  });

  it("a page's: every cell but the one it is of", () => {
    const value = board();
    const before = structuredClone(value);
    const { nextCursor, cursorBoundary } = cell(value, FROM);
    const page = nerve.page({ ...BOARD, group_key: "A", sub_group_key: "high", cursor: nextCursor! });
    const next = mergePages(value, decodePage(page, pageMeta(FROM, cursorBoundary), context), context);
    expect(shown(next, FROM)).toEqual(["A-high-1", "A-high-2", "A-high-3"]);
    expect(cell(next, FROM).rows[0]).toBe(cell(value, FROM).rows[0]);
    for (const group of ["B", "C"]) expect(next.groups.get(group)).toBe(value.groups.get(group));
    expect(cell(next, at("A", "low"))).toBe(cell(value, at("A", "low")));
    expect(value, "the value before").toEqual(before);
  });

  it("a mark's: every cell but those to be read again, and all of them once those are marked", () => {
    const value = board();
    const before = structuredClone(value);
    const marked = markStale(value, [FROM]);
    expect([marked.stale, cell(marked, FROM)]).toEqual([undefined, { ...cell(value, FROM), stale: true }]);
    for (const group of ["B", "C"]) expect(marked.groups.get(group)).toBe(value.groups.get(group));
    expect(cell(marked, at("A", "low"))).toBe(cell(value, at("A", "low")));
    expect(markStale(marked, [FROM])).toBe(marked);
    expect(markStale(value, [])).toBe(value);
    expect(value, "the value before").toEqual(before);
  });

  it("a mark's of a place the list has never had, or of none it can name: all of its cells", () => {
    const value = board();
    for (const place of [at("D", "high"), null]) {
      const marked = markStale(value, [place]);
      expect(marked.stale).toBe(true);
      for (const group of COLUMNS) expect(marked.groups.get(group)).toBe(value.groups.get(group));
      expect(markStale(marked, [place])).toBe(marked);
    }
  });
});

describe("what a list's counters are counted by", () => {
  it("is one copy of the rows nerve gave, however many counters the read set", () => {
    const next = moved(board());
    expect(evidence(next), "the list, its columns, cells and lanes").toHaveLength(1 + 3 + 6 + 2);
    expect(reads(next).size).toBe(1);
    expect(rows(next).size, "two rows of each of the six cells").toBe(12);
  });

  it("is of each read its own: a cell's page beside the board's", () => {
    const value = moved(board());
    const { nextCursor, cursorBoundary } = cell(value, FROM);
    const page = nerve.page({ ...BOARD, group_key: "A", sub_group_key: "high", cursor: nextCursor! });
    const next = mergePages(value, decodePage(page, pageMeta(FROM, cursorBoundary), context), context);
    expect(reads(next).size).toBe(2);
    expect(rows(next).size, "and the third row of the cell").toBe(13);
  });

  it("cannot be written, as each counter would then be told what another was", () => {
    for (const { held, read } of evidence(moved(board()))) expect([frozen(held), frozen(read)]).toEqual([true, true]);
  });
});
