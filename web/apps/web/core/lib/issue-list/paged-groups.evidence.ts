/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Issue } from "@nerve/api-client";
import type { Membership } from "./filter-words";
import { beforeIssue, issueMembership, issueParts } from "./issue-membership";
import { compareIssueTime, compareRows, issueSortKey } from "./issue-order";
import type { ListContext, PageAnswer, PagedGroups, PageRange, Row } from "./paged-groups";
import type { ConfirmedIssueChange } from "./paged-groups.changes";
import { countsPart, pagePartKey, partCounter, type CounterRef, type PagePart } from "./paged-groups.refs";

/**
 * The rows that came with a count, all that it counts if complete; earlier, those of the pages before, which the count
 * came after: they tell that a work item was there, not that it was counted.
 */
export type RowEvidence = Readonly<{ rows: readonly Row[]; complete: boolean; earlier?: readonly Row[] }>;
/** What one read gave: one for all the counters it set, in every value since. */
export type ReadEvidence = Readonly<{
  whole: boolean;
  parts: readonly Readonly<{ part: Readonly<PagePart>; rows: readonly Row[]; range: Readonly<PageRange> }>[];
}>;
export type CounterEvidence = Readonly<{
  sourceID: number;
  held: RowEvidence;
  /** None where another count came while the read was out (mergePages): neither read tells what is counted. */
  read?: ReadEvidence;
  /** What the changes made since have left of their work items: counted or not, or undefined, untold (isUntold). */
  confirmed: ReadonlyMap<string, Readonly<{ updatedAt: string | null; member: Membership }>>;
}>;
function covers(read: ReadEvidence, part: PagePart, issue: Issue, context: ListContext): boolean {
  const entry = read.parts.find((item) => item.part.group === part.group && item.part.subgroup === part.subgroup);
  if (!entry) return read.whole;
  const row = { id: issue.id, key: issueSortKey(issue, context.query.order_by ?? "-created_at", context.catalog) };
  const order = context.query.order_by ?? "-created_at";
  return (
    (!entry.range.lower || compareRows(row, entry.range.lower, order) > 0) &&
    (entry.range.complete || (!!entry.range.upper && compareRows(row, entry.range.upper, order) <= 0))
  );
}
/** The original read's version relation, shared by replay and a reset counter. */
export function answerTiming(
  read: ReadEvidence,
  change: ConfirmedIssueChange,
  context: ListContext
): {
  phase: "before" | "after" | "newer" | "unknown";
  inferred: boolean;
} {
  const rows = read.parts.flatMap((entry) => entry.rows).filter((row) => row.id === change.id);
  if (rows.length)
    return {
      phase:
        change.after && rows.some((row) => compareIssueTime(row.updatedAt, change.after!.updated_at) > 0)
          ? "newer"
          : change.after && rows.some((row) => compareIssueTime(row.updatedAt, change.after!.updated_at) === 0)
            ? "after"
            : "before",
      inferred: false,
    };
  const covered = (issue: Issue) =>
    issueParts(issue, context).some((part) => {
      return issueMembership(issue, context, partCounter(part)) === true && covers(read, part, issue, context);
    });
  const before = beforeIssue(change.beforeSnapshot);
  if (change.after && covered(change.after)) return { phase: "before", inferred: true };
  if (before && covered(before)) return { phase: "after", inferred: true };
  return { phase: "unknown", inferred: false };
}
export function priorAnswerMembership(
  read: ReadEvidence,
  change: ConfirmedIssueChange,
  context: ListContext,
  ref: CounterRef
): Membership {
  const parts = read.parts.filter((entry) => countsPart(ref, entry.part));
  if (parts.some((entry) => entry.rows.some((row) => row.id === change.id))) return true;
  const before = beforeIssue(change.beforeSnapshot);
  const membership = issueMembership(before, context, ref);
  if (membership === false) return false;
  const relevant = before
    ? issueParts(before, context).filter((part) => countsPart(ref, part))
    : // the list's own count, given with the page of one part, counts others that the page says nothing of
      read.whole || ref.kind !== "outer"
      ? parts.map((entry) => entry.part)
      : [];
  if (
    relevant.length &&
    relevant.every((part) =>
      before
        ? covers(read, part, before, context)
        : parts.some(
            (entry) =>
              entry.part.group === part.group &&
              entry.part.subgroup === part.subgroup &&
              entry.range.lower === null &&
              entry.range.complete
          )
    )
  )
    return false;
  return membership;
}
/** Held rows predate subsequent partial mutations; they prove only their own count. */
export function priorRowMembership(
  held: RowEvidence,
  change: ConfirmedIssueChange,
  context: ListContext,
  ref: CounterRef
): Membership {
  const row = held.rows.find((item) => item.id === change.id);
  if (row)
    return change.after && compareIssueTime(row.updatedAt, change.after.updated_at) === 0
      ? issueMembership(change.after, context, ref)
      : true;
  if (held.complete && !held.earlier?.some((item) => item.id === change.id)) return false;
  return issueMembership(beforeIssue(change.beforeSnapshot), context, ref);
}
/**
 * Whether a counter has counted a work item as it was before a change of it (old); whether its read tells so, or nerve
 * may as well have counted it as after the change (told); and whether that is told only by where the read lacks it
 * (inferred).
 */
export type PriorCount = Readonly<{ old: Membership; told: boolean; inferred: boolean }>;
/**
 * Whether nobody can tell if the counter has counted the work item: nerve may have made a change of it before it counted
 * or after, or nobody knew what it was before that. Its later changes do not tell either: none of them is counted until
 * nerve counts again.
 */
export function isUntold(source: CounterEvidence, id: string): boolean {
  return source.confirmed.has(id) && source.confirmed.get(id)!.member === undefined;
}
/**
 * Whether an earlier change of the work item, made on what the counter was counted by, has left it counted; undefined
 * where none was made, or none tells. It is past what the read gave of the work item, which says nothing of it any more.
 */
export function confirmedMembership(
  source: CounterEvidence | undefined,
  change: ConfirmedIssueChange,
  context: ListContext,
  ref: CounterRef
): Membership {
  const fact = source?.confirmed.get(change.id);
  if (fact?.member === undefined || fact.updatedAt === null || !change.after) return fact?.member;
  return compareIssueTime(fact.updatedAt, change.after.updated_at) === 0
    ? issueMembership(change.after, context, ref)
    : fact.member;
}
/** Whether a count that no read tells of has the work item: known only where the change leaves that as it was. */
export function unmovedMembership(change: ConfirmedIssueChange, context: ListContext, ref: CounterRef): Membership {
  const next = issueMembership(change.after, context, ref);
  return issueMembership(beforeIssue(change.beforeSnapshot), context, ref) === next ? next : undefined;
}
export function priorCounterMembership(
  source: CounterEvidence,
  change: ConfirmedIssueChange,
  context: ListContext,
  ref: CounterRef,
  heldSources: ReadonlySet<number>
): PriorCount {
  const confirmed = confirmedMembership(source, change, context, ref);
  if (confirmed !== undefined) return { old: confirmed, told: true, inferred: false };
  if (heldSources.has(source.sourceID))
    return { old: priorRowMembership(source.held, change, context, ref), told: true, inferred: false };
  if (!source.read) return { old: unmovedMembership(change, context, ref), told: true, inferred: false };
  const { phase, inferred } = answerTiming(source.read, change, context);
  return {
    old:
      phase === "after"
        ? issueMembership(change.after, context, ref)
        : priorAnswerMembership(source.read, change, context, ref),
    told: phase === "before" || phase === "after",
    inferred: inferred && change.after !== null,
  };
}

/**
 * Only currently held source identities authorize a future operation's frozen Before: those of the counters, and the
 * whole read's, which gave none of a group that the list has yet to have (counterSources).
 */
export function heldCounterSources(value: PagedGroups | undefined): ReadonlySet<number> {
  if (!value) return new Set();
  const sources = [...(value.counterEvidence?.values() ?? [])].map((source) => source.sourceID);
  return new Set([value.read?.sourceID ?? 0, ...sources]);
}

/** Extract untouched raw evidence before any rows are merged or confirmed; frozen all through, as counters share it. */
export function pageEvidence(answer: PageAnswer): ReadEvidence {
  const parts = answer.read.rowParts.map((part) => {
    const group = answer.groups.get(part.group);
    const rows = (part.subgroup === undefined ? group : group?.subgroups?.get(part.subgroup))?.rows ?? [];
    return Object.freeze({ part, rows, range: answer.read.ranges.get(pagePartKey(part))! });
  });
  return Object.freeze({ whole: answer.read.part === null, parts: Object.freeze(parts) });
}

/**
 * Whether a counter's source has a strictly later fact of the work item, which supersedes the change for this counter
 * alone. A read is looked through once for all the counters that share it.
 */
export function counterSupersedes({ id, after }: ConfirmedIssueChange): (source: CounterEvidence) => boolean {
  if (!after) return () => false;
  const newer = (version: string) => compareIssueTime(version, after.updated_at) > 0;
  const hasNewer = (rows: readonly Row[]) => rows.some((row) => row.id === id && newer(row.updatedAt));
  const reads = new Map<ReadEvidence, boolean>();
  const readHasNewer = (read: ReadEvidence): boolean => {
    const known = reads.get(read) ?? read.parts.some((part) => hasNewer(part.rows));
    reads.set(read, known);
    return known;
  };
  return ({ confirmed, held, read }) => {
    const version = confirmed.get(id)?.updatedAt;
    return (
      (!!version && newer(version)) ||
      hasNewer(held.rows) ||
      hasNewer(held.earlier ?? []) ||
      (!!read && readHasNewer(read))
    );
  };
}
