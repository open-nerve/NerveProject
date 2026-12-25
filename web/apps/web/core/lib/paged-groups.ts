/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Issue, IssueListPage } from "@nerve/api-client";
import type { MemberIssueQuery, ProjectIssueQuery, WorkspaceIssueQuery } from "@/services/issue/issue-list.service";
import { compareIssueTime, compareRows, issueSortKey, type IssueCatalog } from "./issue-order";

import {
  beforeIssue,
  issueMembership,
  issueParts,
  samePlace,
  subgroupField,
  type Membership,
} from "./issue-membership";

import { emptyGroup, GroupsDraft } from "./paged-groups.draft";
import {
  counterKey,
  counterSupersedes,
  isUntold,
  priorCounterMembership,
  pageEvidence,
  priorRowMembership,
  type CounterEvidence,
  type PriorCount,
  type RowEvidence,
} from "./paged-groups.evidence";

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
export type PagePart = { group: string; subgroup?: string };
export type CounterRef =
  | { kind: "outer" }
  | { kind: "group"; group: string }
  | { kind: "cell"; group: string; subgroup: string }
  | { kind: "subgroup"; subgroup: string };
export type PageReadMeta = {
  sourceID: number;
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

/** Stable identity for a group or cell; cannot collide on delimiter characters. */
export function pagePartKey(part: PagePart): string {
  return JSON.stringify([part.group, part.subgroup]);
}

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

function checkedTotal(total: number): number {
  if (!Number.isSafeInteger(total) || total < 0) throw new Error("Unsafe page count");
  return total;
}

function copyBoundary(boundary: Boundary | null): Boundary | null {
  return boundary === null ? null : { id: boundary.id, key: boundary.key };
}

/** Decode only a raw response. A merged model must never be passed as read evidence.
 * Input ranges hold the cursor boundary captured when issuing the request. Output
 * ranges, rowParts and resetCounters describe this response alone. For whole reads,
 * input rowParts/counters may name known empty groups omitted by the server.
 */
export function decodePage(page: IssueListPage, meta: PageReadMeta, context: ListContext): PageAnswer {
  checkedTotal(page.total);
  if (!Number.isSafeInteger(meta.sourceID) || meta.sourceID < 1) throw new Error("Missing page source identity");
  const read: PageReadMeta = {
    sourceID: meta.sourceID,
    part: meta.part ? { ...meta.part } : null,
    first: meta.first,
    ranges: new Map(),
    resetCounters: [],
    rowParts: [],
  };
  // A selected page's total belongs to its group/cell, never to outer or its parent.
  const draft = new GroupsDraft({ total: meta.part === null ? page.total : 0, groups: new Map() });
  const counterKeys = new Set<string>();
  function counter(ref: CounterRef) {
    const key = JSON.stringify([ref.kind, "group" in ref ? ref.group : null, "subgroup" in ref ? ref.subgroup : null]);
    if (!counterKeys.has(key)) {
      counterKeys.add(key);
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
    counter(
      part.subgroup === undefined
        ? { kind: "group", group: part.group }
        : { kind: "cell", group: part.group, subgroup: part.subgroup }
    );
  }
  if (meta.part !== null) {
    decodeRows(meta.part, page.total, page.data ?? [], page.next_cursor ?? null);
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
    if (ref.kind === "subgroup") {
      if (draft.value.subgroupTotals) {
        if (!draft.subgroupTotals.has(ref.subgroup)) draft.subgroupTotals.set(ref.subgroup, 0);
        counter(ref);
      }
    } else if (ref.kind !== "outer") {
      draft.group(ref);
      counter(ref);
    }
  }
  for (const group of draft.value.groups.keys()) counter({ kind: "group", group });
  return { ...draft.value, read };
}

export type Before = { kind: "known"; issue: Issue } | { kind: "absent" } | { kind: "unknown" };
export type ConfirmedIssueChange = {
  id: string;
  beforeSnapshot: Before;
  after: Issue | import("@nerve/api-client").IssueDetail | null;
  drop?: PagePart & { beforeId?: string; afterId?: string };
};
export type GroupChangeResult = { value: PagedGroups; verifyIds: string[] };

/** The group, or the cell of a lane, that part names. */
export function groupAt(value: PagedGroups, part: PagePart): Group | undefined {
  const group = value.groups.get(part.group);
  return part.subgroup === undefined ? group : group?.subgroups?.get(part.subgroup);
}
/** The parts that have rows of their own: the groups, or the cells of those divided into lanes. */
export function rowParts(value: PagedGroups): PagePart[] {
  return [...value.groups].flatMap(([group, data]) =>
    data.subgroups ? [...data.subgroups.keys()].map((subgroup) => ({ group, subgroup })) : [{ group }]
  );
}
function counters(value: PagedGroups): CounterRef[] {
  const refs: CounterRef[] = [{ kind: "outer" }];
  for (const [group, data] of value.groups) {
    refs.push({ kind: "group", group });
    for (const subgroup of data.subgroups?.keys() ?? []) refs.push({ kind: "cell", group, subgroup });
  }
  for (const subgroup of value.subgroupTotals?.keys() ?? []) refs.push({ kind: "subgroup", subgroup });
  return refs;
}
function partCounter(part: PagePart): CounterRef {
  return part.subgroup === undefined
    ? { kind: "group", group: part.group }
    : { kind: "cell", group: part.group, subgroup: part.subgroup };
}
function counterValue(value: PagedGroups, ref: CounterRef): number {
  return ref.kind === "outer"
    ? value.total
    : ref.kind === "subgroup"
      ? (value.subgroupTotals?.get(ref.subgroup) ?? 0)
      : (groupAt(value, ref)?.total ?? 0);
}
function setCounter(draft: GroupsDraft, ref: CounterRef, total: number) {
  checkedTotal(total);
  if (ref.kind === "outer") draft.value.total = total;
  else if (ref.kind === "subgroup") draft.subgroupTotals.set(ref.subgroup, total);
  // A group whose count stays the same is not copied for it.
  else if (groupAt(draft.value, ref)?.total !== total) draft.group(ref).total = total;
}
const sorted = (rows: Iterable<Row>, context: ListContext): readonly Row[] =>
  Object.freeze([...rows].toSorted((a, b) => compareRows(a, b, context.query.order_by ?? "-created_at")));
function farther(a: Boundary | null, b: Boundary | null, context: ListContext): Boundary | null {
  return copyBoundary(!a || (b && compareRows(a, b, context.query.order_by ?? "-created_at") < 0) ? b : a);
}
function counterParts(value: PagedGroups, ref: CounterRef): PagePart[] {
  if (ref.kind === "cell") return [{ group: ref.group, subgroup: ref.subgroup }];
  if (ref.kind === "group")
    return value.groups.get(ref.group)?.subgroups
      ? [...value.groups.get(ref.group)!.subgroups!.keys()].map((subgroup) => ({ group: ref.group, subgroup }))
      : [{ group: ref.group }];
  return rowParts(value).filter((part) => ref.kind === "outer" || part.subgroup === ref.subgroup);
}
function counterRows(value: PagedGroups, ref: CounterRef): RowEvidence {
  const groups = counterParts(value, ref).map((part) => groupAt(value, part));
  return Object.freeze({
    rows: Object.freeze(groups.flatMap((group) => group?.rows ?? [])),
    complete: groups.every((group) => !group || group.nextCursor === null),
  });
}
/**
 * What each counter of the value was counted by. One that the value says nothing of yet was counted by the rows it holds
 * now and by the read it came with; what that read gave is one for all the counters it set, never a copy for each.
 */
function counterSources(value: PagedGroups): (ref: CounterRef) => CounterEvidence {
  const sourceID = value.read?.sourceID ?? 0;
  const read = value.counterEvidence
    ? [...value.counterEvidence.values()].find((source) => source.sourceID === sourceID)?.read
    : value.read && pageEvidence({ ...value, read: value.read });
  return (ref) =>
    value.counterEvidence?.get(counterKey(ref)) ?? {
      sourceID,
      held: counterRows(value, ref),
      read,
      confirmed: new Map(),
    };
}

/** Merge owns exactly the response write set; continuation totals replace local totals. */
export function mergePages(value: PagedGroups, answer: PageAnswer, context: ListContext): PagedGroups {
  const draft = new GroupsDraft(answer.read.part === null ? answer : value);
  if (answer.read.part !== null) {
    const refs = counters(value).concat(counters(answer));
    for (const part of answer.read.rowParts) {
      if (part.subgroup !== undefined) refs.push({ kind: "subgroup", subgroup: part.subgroup });
    }
    const held = counterSources(value);
    for (const ref of refs) draft.counterEvidence.set(counterKey(ref), held(ref));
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
    target.boundary = farther(old?.boundary ?? null, raw.boundary, context);
    target.cursorBoundary = copyBoundary(raw.cursorBoundary);
    target.nextCursor = raw.nextCursor;
    // A later page says nothing of the rows before it: those to be read again still are.
    target.stale = raw.stale || (!answer.read.first && !!old?.stale);
  }
  const answered = counterSources(answer);
  for (const ref of answer.read.resetCounters) {
    setCounter(draft, ref, counterValue(answer, ref));
    const source = answered(ref);
    if (!answer.read.first) {
      const held = Object.freeze({ ...source.held, earlier: counterRows(value, ref).rows });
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

/** Shared placement/count mechanics; replay supplies only its response-owned write set. */
export function applyGroupChange(
  value: PagedGroups,
  change: ConfirmedIssueChange,
  context: ListContext,
  options?: { answer: PageAnswer; phase: "before" | "after" | "unknown"; old: (ref: CounterRef) => Membership },
  heldSources: ReadonlySet<number> = new Set()
): GroupChangeResult {
  if (context.scope === "project" && context.empty) return { value, verifyIds: [] };
  const before = beforeIssue(change.beforeSnapshot);
  // Workspace is immutable on an issue. A foreign confirmation cannot affect
  // this cross-project scope even when its frozen before snapshot was unavailable.
  const scopedIssue = change.after ?? before;
  if (context.scope !== "project" && scopedIssue && scopedIssue.workspace_id !== context.workspaceID)
    return { value, verifyIds: [] };
  const source = counterSources(value);
  const supersedes = counterSupersedes(change);
  const superseded = (ref: CounterRef) => !options && supersedes(source(ref));
  if (!options && counters(value).every(superseded)) return { value, verifyIds: [] };
  const draft = new GroupsDraft(value);
  const result = draft.value;
  const relevant = issueParts(before, context).concat(issueParts(change.after, context));
  if (change.drop) relevant.push(change.drop);
  const whole = !options || options.answer.read.part === null;
  if (whole)
    for (const part of relevant) {
      if (!groupAt(result, part)) draft.group(part);
      if (part.subgroup !== undefined && !result.subgroupTotals?.has(part.subgroup))
        draft.subgroupTotals.set(part.subgroup, 0);
    }
  const refs = whole ? counters(result) : options.answer.read.resetCounters;
  const parts = whole ? rowParts(result) : options.answer.read.rowParts;
  const uncertain = new Set<string>();
  const verifyIds = new Set<string>();
  function mark(ref: CounterRef) {
    for (const part of counterParts(result, ref)) {
      const member = partCounter(part);
      if (
        issueMembership(before, context, member) !== false ||
        issueMembership(change.after, context, member) !== false ||
        groupAt(result, part)?.rows.some((row) => row.id === change.id)
      )
        uncertain.add(pagePartKey(part));
    }
  }
  function prior(ref: CounterRef, evidence: CounterEvidence, next: Membership): PriorCount {
    const untold = { old: undefined, told: true, inferred: false };
    if (options?.phase === "after") return { old: next, told: true, inferred: false };
    if (isUntold(evidence, change.id)) return untold;
    const found = options
      ? { old: options.old(ref), told: options.phase === "before", inferred: false }
      : priorCounterMembership(evidence, change, context, ref, heldSources);
    // A count of none has not counted it, whatever says so: someone else has changed the list since nerve counted.
    return found.old && counterValue(result, ref) === 0 ? untold : found;
  }
  for (const ref of refs) {
    if (superseded(ref)) continue;
    const next = issueMembership(change.after, context, ref);
    const evidence = source(ref);
    draft.counterEvidence.set(counterKey(ref), evidence);
    const leave = (member: Membership) => {
      const fact = { updatedAt: change.after?.updated_at ?? null, member };
      const confirmed = new Map(evidence.confirmed).set(change.id, fact);
      draft.counterEvidence.set(counterKey(ref), { ...evidence, confirmed });
    };
    const { old, told, inferred } = prior(ref, evidence, next);
    if (inferred) verifyIds.add(change.id);
    const affected = old !== false || next !== false;
    if (!told || old === undefined || next === undefined) {
      if (affected) mark(ref);
      // nerve has counted old or, where its read does not tell, maybe next: untold, but where those are the same.
      if (told ? old === undefined : old !== next) leave(undefined);
      continue;
    }
    if (options?.phase !== "after") setCounter(draft, ref, counterValue(result, ref) + Number(next) - Number(old));
    leave(next);
  }
  for (const part of parts) {
    const { rows } = groupAt(result, part) ?? draft.group(part);
    const ref = partCounter(part);
    if (superseded(ref)) continue;
    const next = issueMembership(change.after, context, ref);
    const old =
      options?.phase === "after"
        ? next
        : options
          ? options.old(ref)
          : priorRowMembership(counterRows(value, ref), change, context, ref);
    const affected = old !== false || next !== false || rows.some((row) => row.id === change.id);
    if ((options?.phase === "unknown" || old === undefined || next === undefined) && affected) {
      draft.group(part).stale = true;
      continue;
    }
    if (uncertain.has(pagePartKey(part))) draft.group(part).stale = true;
    if (!affected) continue;
    const group = draft.group(part);
    group.rows = Object.freeze(rows.filter((row) => row.id !== change.id));
    if (!next || !change.after) continue;
    const row: Row = Object.freeze({
      id: change.id,
      key: issueSortKey(change.after, context.query.order_by ?? "-created_at", context.catalog),
      updatedAt: change.after.updated_at,
    });
    const drop = change.drop && samePlace(change.drop, part);
    if (drop) group.boundary = farther(group.boundary, row, context);
    if (
      drop ||
      group.nextCursor === null ||
      (group.boundary && compareRows(row, group.boundary, context.query.order_by ?? "-created_at") <= 0)
    )
      group.rows = sorted([...group.rows, row], context);
  }
  // A lane parent has no rows but must report uncertainty in its independent count.
  if (subgroupField(context))
    for (const [key, group] of result.groups) {
      if ([...(group.subgroups?.keys() ?? [])].some((subgroup) => uncertain.has(pagePartKey({ group: key, subgroup }))))
        draft.group({ group: key }).stale = true;
    }
  return { value: result, verifyIds: [...verifyIds] };
}
export function confirmGroups(
  value: PagedGroups,
  change: ConfirmedIssueChange,
  context: ListContext,
  heldSources: ReadonlySet<number> = new Set()
): GroupChangeResult {
  return applyGroupChange(value, change, context, undefined, heldSources);
}
