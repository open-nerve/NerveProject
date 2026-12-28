/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Issue, IssuePage } from "@nerve/api-client";
import type { MemberIssueQuery, ProjectIssueQuery, WorkspaceIssueQuery } from "./queries";
import { compareIssueTime, compareRows, issueSortKey, type IssueCatalog } from "./issue-order";

import { issueMembership, mayShare } from "./issue-membership";

import {
  checkedTotal,
  counters,
  counterSources,
  counterValue,
  groupAt,
  rowParts,
  setCounter,
} from "./paged-groups.counters";
import { emptyGroup, GroupsDraft } from "./paged-groups.draft";
import { counterKey, pagePartKey, partCounter, type CounterRef, type PagePart } from "./paged-groups.refs";
import type { CounterEvidence } from "./paged-groups.evidence";

export type SortKey = string | number | bigint | null;
export type Boundary = { key: SortKey; id: string };
export type Row = Readonly<Boundary & { updatedAt: string }>;
export type Group = Readonly<{
  total: number;
  rows: readonly Row[];
  nextCursor: string | null;
  boundary: Boundary | null;
  cursorBoundary: Boundary | null;
  stale: boolean;
  subgroups?: ReadonlyMap<string, Group>;
}>;
/** A value of a list, never written once given out: the next one shares with it all that is the same (GroupsDraft). */
export type PagedGroups = Readonly<{
  total: number;
  groups: ReadonlyMap<string, Group>;
  /** The list is to be read again as a whole, as what has changed is not in its groups alone. */
  stale?: boolean;
  subgroupTotals?: ReadonlyMap<string, number>;
  read?: PageReadMeta;
  counterEvidence?: ReadonlyMap<string, CounterEvidence>;
}>;
export type PageRange = { lower: Boundary | null; upper: Boundary | null; complete: boolean };
export type PageReadMeta = {
  /** The number of the read, greater for one answered later. */
  sourceID: number;
  /** The number of the last read answered by when this one was asked for: nerve had counted for all those before. */
  askedAfter: number;
  part: PagePart | null;
  ranges: Map<string, PageRange>;
  first: boolean;
  resetCounters: CounterRef[];
  rowParts: PagePart[];
};
export type PageAnswer = PagedGroups & { read: PageReadMeta };
export type ListContext = (
  | { scope: "project"; projectID: string; query: ProjectIssueQuery; empty?: boolean }
  | { scope: "member"; userID: string; workspaceSlug: string; workspaceID: string; query: MemberIssueQuery }
  | { scope: "workspace"; workspaceSlug: string; workspaceID: string; query: WorkspaceIssueQuery }
) & { catalog: IssueCatalog; currentUserID: string };

/** Whether the group has any work item: by its cells, if it has them, as one read alone brings its own total only. */
function holdsIssues({ total, subgroups }: Group): boolean {
  return subgroups ? [...subgroups.values()].some(holdsIssues) : total > 0;
}

/**
 * The keys of the groups that hold work items. A list keeps every group it has had (mergePages), empty once its last
 * work item has left it or nerve's answer leaves it out.
 */
export function nonEmptyGroups(groups: ReadonlyMap<string, Group> | undefined): string[] {
  return [...(groups ?? [])].flatMap(([key, group]) => (holdsIssues(group) ? [key] : []));
}

function copyBoundary(boundary: Boundary | null): Boundary | null {
  return boundary === null ? null : { id: boundary.id, key: boundary.key };
}

/** Decode only a raw response. A merged model must never be passed as read evidence.
 * Input ranges hold the cursor boundary captured when issuing the request. Output
 * ranges, rowParts and resetCounters describe this response alone. For whole reads,
 * input rowParts/counters may name known empty groups omitted by the server.
 */
export function decodePage(page: IssuePage, meta: PageReadMeta, context: ListContext): PageAnswer {
  checkedTotal(page.total);
  if (!Number.isSafeInteger(meta.sourceID) || meta.sourceID < 1) throw new Error("Missing page source identity");
  const read: PageReadMeta = {
    sourceID: meta.sourceID,
    askedAfter: meta.askedAfter,
    part: meta.part ? { ...meta.part } : null,
    first: meta.first,
    ranges: new Map(),
    resetCounters: [],
    rowParts: [],
  };
  // A selected page's total belongs to its group/cell, never to its parent; it brings those beside it.
  const draft = new GroupsDraft({ total: meta.part === null ? page.total : 0, groups: new Map() });
  const counted = new Set<string>();
  function counter(ref: CounterRef) {
    const key = counterKey(ref);
    if (!counted.has(key)) {
      counted.add(key);
      read.resetCounters.push({ ...ref });
    }
  }
  function decodeRows(part: PagePart, total: number, data: Issue[], nextCursor: string | null) {
    const key = pagePartKey(part);
    const originalLower = meta.ranges.get(key)?.lower;
    if (!meta.first && !originalLower) throw new Error("Missing continuation boundary");
    const lower = meta.first ? null : Object.freeze(copyBoundary(originalLower ?? null));
    const rows = data.map((issue): Row => {
      // Every displayed count is checked even when this list sorts by another field.
      checkedTotal(issue.sub_issues_count);
      checkedTotal(issue.link_count);
      checkedTotal(issue.attachment_count);
      compareIssueTime(issue.updated_at, issue.updated_at);
      return Object.freeze({
        id: issue.id,
        key: issueSortKey(issue, context.query.order_by ?? "-created_at", context.catalog),
        updatedAt: issue.updated_at,
      });
    });
    const last = rows.at(-1);
    const upper = last ? Object.freeze({ id: last.id, key: last.key }) : null;
    const group = draft.group(part);
    group.total = checkedTotal(total);
    group.rows = Object.freeze(rows);
    group.nextCursor = nextCursor;
    group.boundary = copyBoundary(upper ?? lower);
    group.cursorBoundary = copyBoundary(upper ?? lower);
    read.ranges.set(key, Object.freeze({ lower, upper, complete: nextCursor === null }));
    read.rowParts.push(Object.freeze({ ...part }));
    counter(partCounter(part));
  }
  if (meta.part !== null) {
    decodeRows(meta.part, page.total, page.data ?? [], page.next_cursor ?? null);
    // How many the list has is what its groups have together (listTotal), unless they may share work items; and so
    // have the column and the lane of a cell what their cells have (groupTotal, laneTotal).
    if (!mayShare(context.query)) return { ...draft.value, read };
    const { group, subgroup } = meta.part;
    const beside: [CounterRef, number | undefined][] = [[{ kind: "outer" }, page.list_total]];
    if (subgroup !== undefined)
      beside.push([{ kind: "group", group }, page.group_total], [{ kind: "subgroup", subgroup }, page.subgroup_total]);
    for (const [ref, total] of beside) {
      if (total === undefined) continue;
      setCounter(draft, ref, total);
      counter(ref);
    }
    return { ...draft.value, read };
  }
  counter({ kind: "outer" });
  if (page.groups !== undefined) {
    for (const group of page.groups) {
      const part = { group: group.key };
      const target = draft.group(part);
      target.total = checkedTotal(group.total);
      counter({ kind: "group", group: group.key });
      if (group.subgroups !== undefined) {
        target.subgroups ??= new Map();
        for (const cell of group.subgroups) {
          decodeRows({ ...part, subgroup: cell.key }, cell.total, cell.data, cell.next_cursor);
        }
      } else decodeRows(part, group.total, group.data ?? [], group.next_cursor ?? null);
    }
  } else decodeRows({ group: "" }, page.total, page.data ?? [], page.next_cursor ?? null);
  if (page.subgroup_totals !== undefined) {
    const lanes = draft.subgroupTotals;
    for (const subgroup of page.subgroup_totals) {
      lanes.set(subgroup.key, checkedTotal(subgroup.total));
      counter({ kind: "subgroup", subgroup: subgroup.key });
    }
  }
  // Whole responses reset omitted known groups/cells to zero. Selected responses
  // return above, so unrelated parts cannot accidentally acquire read evidence.
  for (const part of meta.rowParts) {
    if (!read.ranges.has(pagePartKey(part))) decodeRows(part, 0, [], null);
  }
  for (const ref of meta.resetCounters) {
    switch (ref.kind) {
      case "outer":
        break;
      case "subgroup":
        if (draft.value.subgroupTotals) {
          if (!draft.subgroupTotals.has(ref.subgroup)) draft.subgroupTotals.set(ref.subgroup, 0);
          counter(ref);
        }
        break;
      case "group":
      case "cell":
        draft.group(ref);
        counter(ref);
        break;
      default:
        ref satisfies never;
    }
  }
  for (const group of draft.value.groups.keys()) counter({ kind: "group", group });
  return { ...draft.value, read };
}

/** The rows in the list's order. */
export const sorted = (rows: Iterable<Row>, context: ListContext): readonly Row[] =>
  Object.freeze([...rows].toSorted((a, b) => compareRows(a, b, context.query.order_by ?? "-created_at")));
/** The boundary that is the further down the list. */
export function farther(a: Boundary | null, b: Boundary | null, context: ListContext): Boundary | null {
  return copyBoundary(!a || (b && compareRows(a, b, context.query.order_by ?? "-created_at") < 0) ? b : a);
}
/** Merge owns exactly the response write set; continuation totals replace local totals. */
export function mergePages(value: PagedGroups, answer: PageAnswer, context: ListContext): PagedGroups {
  const draft = new GroupsDraft(answer.read.part === null ? answer : value);
  const before = counterSources(value);
  if (answer.read.part !== null) {
    const refs = counters(value).concat(counters(answer));
    for (const part of answer.read.rowParts) {
      if (part.subgroup !== undefined) refs.push({ kind: "subgroup", subgroup: part.subgroup });
    }
    for (const ref of refs) draft.counterEvidence.set(counterKey(ref), before(ref));
  }
  const parts = answer.read.part === null ? rowParts(value).concat(answer.read.rowParts) : answer.read.rowParts;
  for (const part of parts) {
    const old = groupAt(value, part);
    const raw = groupAt(answer, part) ?? emptyGroup();
    const target = draft.group(part);
    const rows = new Map<string, Row>();
    for (const row of answer.read.first ? [] : (old?.rows ?? [])) rows.set(row.id, row);
    for (const row of raw.rows) rows.set(row.id, row);
    target.rows = sorted(rows.values(), context);
    // Read from its start, a part reaches as far as that read did: past it are rows that nobody has shown the user yet.
    target.boundary = answer.read.first
      ? copyBoundary(raw.boundary)
      : farther(old?.boundary ?? null, raw.boundary, context);
    target.cursorBoundary = copyBoundary(raw.cursorBoundary);
    target.nextCursor = raw.nextCursor;
    // A later page says nothing of the rows before it: those to be read again still are.
    target.stale = raw.stale || (!answer.read.first && !!old?.stale);
  }
  const answered = counterSources(answer);
  const earlier = answer.read.rowParts.flatMap((part) => groupAt(value, part)?.rows ?? []);
  for (const ref of answer.read.resetCounters) {
    // The count held came while this page was out: which of the two nerve made last, nobody can tell.
    const crossed = answer.read.part !== null && before(ref).sourceID > answer.read.askedAfter;
    if (crossed && counterValue(value, ref) !== counterValue(answer, ref)) draft.value.stale = true;
    setCounter(draft, ref, counterValue(answer, ref));
    // Even alike, neither tells of a change that is out as well: one may have counted it, and the other not.
    const source = crossed ? { ...answered(ref), read: undefined } : answered(ref);
    if (!answer.read.first) {
      const held = Object.freeze({ ...source.held, earlier });
      draft.counterEvidence.set(counterKey(ref), { ...source, held });
    } else if (answer.read.part !== null) draft.counterEvidence.set(counterKey(ref), source);
  }
  if (value.stale && !answer.read.first) draft.value.stale = true;
  return draft.value;
}

/**
 * Marks the places to be read again and copies none but them: the value itself where all of them are marked already.
 * For a place it has never had, or cannot name (null), the whole list is, as no read of its parts brings that.
 */
export function markStale(value: PagedGroups, places: readonly (PagePart | null)[]): PagedGroups {
  const fresh = places.filter((place) => !((place && groupAt(value, place)) ?? value).stale);
  if (!fresh.length) return value;
  const draft = new GroupsDraft(value);
  for (const place of fresh) (place && groupAt(value, place) ? draft.group(place) : draft.value).stale = true;
  return draft.value;
}

/**
 * Whether part, as a read from its start left it, was to have the work item by what is known of that: its fields do not
 * rule it out, and it comes no later than the last row read, where part goes on.
 */
export function wasToHave(value: PagedGroups, part: PagePart, issue: Issue, context: ListContext): boolean {
  if (issueMembership(issue, context, partCounter(part)) === false) return false;
  const { nextCursor, cursorBoundary } = groupAt(value, part) ?? emptyGroup();
  if (nextCursor === null || cursorBoundary === null) return true;
  const order = context.query.order_by ?? "-created_at";
  return compareRows({ id: issue.id, key: issueSortKey(issue, order, context.catalog) }, cursorBoundary, order) <= 0;
}
