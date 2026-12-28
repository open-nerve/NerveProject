/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { IssuePage } from "@nerve/api-client";
import { expect, test } from "vitest";
import { issueOf, issuePageOf } from "@/store/issue/fake-issues";
import { decodePage, type ListContext, type PageReadMeta } from "./paged-groups";
import { pagePartKey } from "./paged-groups.refs";

const context: ListContext = {
  scope: "project",
  projectID: "A",
  query: { order_by: "sort_order" },
  currentUserID: "actor",
  catalog: { states: new Map(), labels: new Map(), members: new Map(), cycles: new Map(), modules: new Map() },
};
const first = (): PageReadMeta => ({
  sourceID: 1,
  askedAfter: 0,
  part: null,
  ranges: new Map(),
  first: true,
  resetCounters: [],
  rowParts: [],
});
const row = (id: string, key: number) => ({ ...issueOf(id), sort_order: key });
const part = { group: "high", subgroup: "label" };
const partKey = pagePartKey(part);
function continuation(): PageReadMeta {
  return {
    sourceID: 2,
    askedAfter: 1,
    part: { ...part },
    first: false,
    resetCounters: [],
    rowParts: [],
    ranges: new Map([
      [
        partKey,
        {
          lower: { id: "before", key: 10 },
          upper: null,
          complete: false,
        },
      ],
    ]),
  };
}

test("a page of no groups gives the rows of its work items, which nothing done to the page or to the request changes afterwards", () => {
  const page = issuePageOf([row("a", 1), row("b", 2)], "opaque:do/not/parse");
  page.total = 8;
  const meta = first();
  const answer = decodePage(page, meta, context);
  expect(answer.total).toBe(8);
  expect(answer.groups.get("")).toEqual({
    total: 8,
    rows: [
      { id: "a", key: 1, updatedAt: issueOf("a").updated_at },
      { id: "b", key: 2, updatedAt: issueOf("b").updated_at },
    ],
    nextCursor: "opaque:do/not/parse",
    boundary: { id: "b", key: 2 },
    cursorBoundary: { id: "b", key: 2 },
    stale: false,
  });
  expect(answer.read.ranges.get(pagePartKey({ group: "" }))).toEqual({
    lower: null,
    upper: { id: "b", key: 2 },
    complete: false,
  });
  expect(answer.read.resetCounters).toEqual([{ kind: "outer" }, { kind: "group", group: "" }]);
  expect(answer.read.rowParts).toEqual([{ group: "" }]);
  page.data![0]!.updated_at = "2030-01-01T00:00:00Z";
  page.data![0]!.sort_order = 30;
  meta.ranges.clear();
  expect(answer.groups.get("")?.rows[0]).toEqual({ id: "a", key: 1, updatedAt: "2026-10-28T00:00:00Z" });
});

test("a group and a cell that were asked for and that nerve left out are empty, and read to their end", () => {
  const meta = first();
  meta.rowParts = [{ group: "low" }, { group: "high", subgroup: "missing" }];
  meta.resetCounters = [{ kind: "subgroup", subgroup: "missing" }];
  const answer = decodePage({ total: 0, groups: [], subgroup_totals: [] }, meta, context);
  const empty = { total: 0, rows: [], nextCursor: null, boundary: null, cursorBoundary: null, stale: false };
  expect(answer.groups.get("low")).toEqual(empty);
  expect(answer.groups.get("high")?.subgroups?.get("missing")).toEqual(empty);
  expect(answer.subgroupTotals?.get("missing")).toBe(0);
  expect(answer.read.ranges.get(pagePartKey({ group: "high", subgroup: "missing" }))).toEqual({
    lower: null,
    upper: null,
    complete: true,
  });
});

test("groups and lanes are read wherever nerve gives them, empty or not, each with its own count", () => {
  const page: IssuePage = {
    total: 4,
    groups: [
      { key: "high", total: 3, subgroups: [{ key: "label", total: 2, data: [row("a", 1)], next_cursor: "more" }] },
      { key: "low", total: 1, subgroups: [] },
    ],
    subgroup_totals: [{ key: "label", total: 2 }],
  };
  const answer = decodePage(page, first(), context);
  expect(answer.groups.has("")).toBe(false);
  expect(answer.groups.get("high")?.total).toBe(3);
  expect(answer.groups.get("high")?.rows).toEqual([]);
  expect(answer.groups.get("low")?.subgroups).toEqual(new Map());
  expect(answer.groups.get("high")?.subgroups?.get("label")?.nextCursor).toBe("more");
  expect(answer.subgroupTotals).toEqual(new Map([["label", 2]]));
  expect(answer.read.rowParts).toEqual([part]);
  expect(answer.read.resetCounters).toEqual([
    { kind: "outer" },
    { kind: "group", group: "high" },
    { kind: "cell", ...part },
    { kind: "group", group: "low" },
    { kind: "subgroup", subgroup: "label" },
  ]);
  expect(decodePage({ total: 0, groups: [] }, first(), context).groups.size).toBe(0);
});

test("a group's or a cell's page answers for its own count, and for none around it", () => {
  for (const selected of [{ group: "high" }, part]) {
    const meta = first();
    meta.part = selected;
    const answer = decodePage({ ...issuePageOf([row("a", 11)]), total: 7 }, meta, context);
    expect(answer.total).toBe(0);
    expect(answer.read.rowParts).toEqual([selected]);
    expect(answer.read.resetCounters).toEqual([{ kind: "subgroup" in selected ? "cell" : "group", ...selected }]);
    expect(answer.subgroupTotals).toBeUndefined();
    if ("subgroup" in selected) {
      expect(answer.groups.get("high")?.total).toBe(0);
      expect(answer.groups.get("high")?.subgroups?.get("label")?.total).toBe(7);
    } else expect(answer.groups.get("high")?.total).toBe(7);
  }
});

test("where the next page starts is kept apart from where the rows that are shown end", () => {
  const answer = decodePage(issuePageOf([row("a", 11)], "next"), continuation(), context);
  const group = answer.groups.get("high")!.subgroups!.get("label")!;
  // A later confirmed drop can extend the display window without changing the response proof or cursor.
  group.boundary!.key = 100;
  expect(group.cursorBoundary).toEqual({ id: "a", key: 11 });
  expect(answer.read.ranges.get(partKey)).toEqual({
    lower: { id: "before", key: 10 },
    upper: { id: "a", key: 11 },
    complete: false,
  });
});

test("the last page tells of what is past the one before it, and of nothing earlier, whatever becomes of the request", () => {
  const meta = continuation();
  const answer = decodePage(issuePageOf([row("a", 11)]), meta, context);
  expect(answer.read.ranges.get(partKey)).toEqual({
    lower: { id: "before", key: 10 },
    upper: { id: "a", key: 11 },
    complete: true,
  });
  meta.ranges.get(partKey)!.lower!.key = 999;
  meta.part!.group = "elsewhere";
  expect(answer.read.ranges.get(partKey)?.lower).toEqual({ id: "before", key: 10 });
  expect(answer.read.part).toEqual(part);
});

test("an empty last page leaves the end where it was, and tells of its own cell alone", () => {
  const meta = continuation();
  meta.ranges.set(pagePartKey({ group: "other" }), { lower: null, upper: null, complete: true });
  const answer = decodePage(issuePageOf([]), meta, context);
  expect(answer.groups.get("high")?.subgroups?.get("label")?.cursorBoundary).toEqual({ id: "before", key: 10 });
  expect(answer.read.ranges).toEqual(
    new Map([[partKey, { lower: { id: "before", key: 10 }, upper: null, complete: true }]])
  );
  expect(answer.groups.get("high")?.subgroups?.get("label")?.nextCursor).toBeNull();
});

test("a next page is refused without the place it starts after", () => {
  expect(() => decodePage(issuePageOf([]), { ...continuation(), ranges: new Map() }, context)).toThrow();
});

test("a count too great to be exact is refused, a work item's or a list's", () => {
  const rounded: number = JSON.parse("9007199254740993");
  for (const issue of [
    { ...row("a", 1), sub_issues_count: rounded },
    { ...row("a", 1), link_count: rounded },
    { ...row("a", 1), attachment_count: rounded },
  ]) {
    expect(() => decodePage(issuePageOf([issue]), first(), context)).toThrow();
  }
  for (const page of [
    { ...issuePageOf([]), total: rounded },
    { total: 0, groups: [{ key: "high", total: rounded, data: [], next_cursor: null }] },
    { total: 0, groups: [], subgroup_totals: [{ key: "label", total: rounded }] },
    {
      total: 0,
      groups: [{ key: "high", total: 0, subgroups: [{ key: "label", total: rounded, data: [], next_cursor: null }] }],
    },
  ])
    expect(() => decodePage(page, first(), context)).toThrow();
});

test("a work item whose version is no time is refused", () => {
  expect(() => decodePage(issuePageOf([{ ...row("a", 1), updated_at: "bad" }]), first(), context)).toThrow();
});

test("a member's list that names no order goes by when its work items were created", () => {
  const member: ListContext = {
    scope: "member",
    userID: "member",
    workspaceSlug: "ws",
    workspaceID: "id-ws",
    query: { relation: "assigned" },
    currentUserID: "actor",
    catalog: context.catalog,
  };
  const answer = decodePage(issuePageOf([issueOf("a")]), first(), member);
  expect(answer.groups.get("")?.rows[0]?.key).toBe("2026-10-28T00:00:00Z");
});

test("a cell that a read of the whole list leaves out is answered for with its group, each once, whatever becomes of the request", () => {
  const meta = first();
  meta.rowParts = [{ group: "high", subgroup: "missing" }];
  meta.resetCounters = [
    { group: "high", kind: "group" },
    { kind: "cell", group: "high", subgroup: "missing" },
  ];
  const answer = decodePage({ total: 0, groups: [{ key: "high", total: 0, subgroups: [] }] }, meta, context);
  expect(answer.read.resetCounters.filter((ref) => ref.kind === "group")).toEqual([{ kind: "group", group: "high" }]);
  expect(answer.read.resetCounters.filter((ref) => ref.kind === "cell")).toEqual([
    { kind: "cell", group: "high", subgroup: "missing" },
  ]);
  meta.rowParts[0]!.group = "changed";
  meta.resetCounters[0] = { kind: "outer" };
  meta.resetCounters[1]!.kind = "outer";
  expect(answer.read.rowParts).toEqual([{ group: "high", subgroup: "missing" }]);
  expect(answer.read.resetCounters.filter((ref) => ref.kind === "cell")).toEqual([
    { kind: "cell", group: "high", subgroup: "missing" },
  ]);

  const omitted = first();
  omitted.rowParts = [{ group: "absent", subgroup: "label" }];
  expect(decodePage({ total: 0, groups: [] }, omitted, context).read.resetCounters).toContainEqual({
    kind: "group",
    group: "absent",
  });
});

test("each group has its own next page, or its own end", () => {
  const answer = decodePage(
    {
      total: 3,
      groups: [
        { key: "high", total: 2, data: [row("a", 1)], next_cursor: "opaque-A" },
        { key: "low", total: 1, data: [row("b", 2)], next_cursor: null },
      ],
    },
    first(),
    context
  );
  expect(answer.groups.get("high")?.nextCursor).toBe("opaque-A");
  expect(answer.groups.get("low")?.nextCursor).toBeNull();
  expect(answer.read.ranges.get(pagePartKey({ group: "high" }))?.complete).toBe(false);
  expect(answer.read.ranges.get(pagePartKey({ group: "low" }))?.complete).toBe(true);
});
