/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Issue, IssueDetail } from "@nerve/api-client";
import type { Membership } from "./filter-words";
import { beforeIssue, issueMembership, issueParts, samePlace } from "./issue-membership";
import { compareRows, issueSortKey } from "./issue-order";
import { farther, sorted, type ListContext, type PagedGroups, type PageReadMeta, type Row } from "./paged-groups";
import {
  counterParts,
  counterRows,
  counters,
  counterSources,
  counterValue,
  groupAt,
  rowParts,
  setCounter,
} from "./paged-groups.counters";
import { GroupsDraft } from "./paged-groups.draft";
import {
  counterSupersedes,
  isUntold,
  priorCounterMembership,
  priorRowMembership,
  type CounterEvidence,
  type PriorCount,
} from "./paged-groups.evidence";
import { counterKey, pagePartKey, partCounter, readsAll, type CounterRef, type PagePart } from "./paged-groups.refs";

export type Before = { kind: "known"; issue: Issue } | { kind: "absent" } | { kind: "unknown" };
export type ConfirmedIssueChange = {
  id: string;
  beforeSnapshot: Before;
  after: Issue | IssueDetail | null;
  drop?: PagePart & { beforeId?: string; afterId?: string };
};
export type GroupChangeResult = { value: PagedGroups; verifyIds: string[] };

/**
 * What tells of a list before a change of a work item, which each way of making the change knows by its own means: a
 * confirmation by what each counter was counted by and the rows held (confirmGroups), a read's answer by itself
 * (replayGroups).
 */
export type ChangeBasis = {
  /** Whether what the counter was counted by is past the change, which then is not made there; never unless given. */
  superseded?: (evidence: CounterEvidence) => boolean;
  /** Whether the counter has counted the work item, next being whether it is to once the change is made. */
  counted: (ref: CounterRef, evidence: CounterEvidence, next: Membership) => PriorCount;
  /** Whether the part of the counter has had it among its rows. */
  listed: (ref: CounterRef, next: Membership) => Pick<PriorCount, "old" | "told">;
  /** The read of one part, whose counts and rows alone may be written: all, and what the change adds, unless given. */
  writes?: Pick<PageReadMeta, "part" | "resetCounters" | "rowParts">;
};

/** A change being made: what every step of it reads. */
type Making = {
  draft: GroupsDraft;
  change: ConfirmedIssueChange;
  before: Issue | null | undefined;
  context: ListContext;
  basis: ChangeBasis;
  source: (ref: CounterRef) => CounterEvidence;
  superseded: (ref: CounterRef) => boolean;
};

/**
 * What tells whether a counter has counted a work item, unless nobody can: an earlier change has left it so (isUntold),
 * or the count is none, which has not counted it whatever says so, as someone else has changed the list since.
 */
export function countedBy(
  value: PagedGroups,
  change: ConfirmedIssueChange,
  tell: (ref: CounterRef, evidence: CounterEvidence) => PriorCount
): ChangeBasis["counted"] {
  const untold: PriorCount = { old: undefined, told: true, inferred: false };
  return (ref, evidence) => {
    if (isUntold(evidence, change.id)) return untold;
    const prior = tell(ref, evidence);
    return prior.old && counterValue(value, ref) === 0 ? untold : prior;
  };
}

/** Gives the list the parts and the lanes that the change is to put its work item in, empty as yet. */
function addParts(draft: GroupsDraft, parts: readonly PagePart[]) {
  for (const part of parts) {
    if (!groupAt(draft.value, part)) draft.group(part);
    if (part.subgroup !== undefined && !draft.value.subgroupTotals?.has(part.subgroup))
      draft.subgroupTotals.set(part.subgroup, 0);
  }
}

/** Counts the change. The parts whose rows nobody can tell are uncertain; inferred, if a read tells by what it lacks. */
function adjustCounters(making: Making, refs: readonly CounterRef[]): { uncertain: Set<string>; inferred: boolean } {
  const { draft, change, before, context, basis, source, superseded } = making;
  const uncertain = new Set<string>();
  let inferred = false;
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
    const prior = basis.counted(ref, evidence, next);
    const { old, told } = prior;
    inferred ||= prior.inferred;
    if (told && old !== undefined && next !== undefined) {
      if (next !== old) setCounter(draft, ref, counterValue(draft.value, ref) + Number(next) - Number(old));
      leave(next);
      continue;
    }
    if (old !== false || next !== false)
      for (const part of counterParts(draft.value, ref)) {
        const member = partCounter(part);
        if (
          issueMembership(before, context, member) !== false ||
          issueMembership(change.after, context, member) !== false ||
          groupAt(draft.value, part)?.rows.some((row) => row.id === change.id)
        )
          uncertain.add(pagePartKey(part));
      }
    // nerve has counted it as old says or, where its read does not tell, maybe as next does: the same, for some.
    const nobodyCanTell = told ? old === undefined : old !== next;
    if (!nobodyCanTell) continue;
    leave(undefined);
    // The page of one part counts what that is in too: the other parts, any of which may have it, are not its to mark.
    if (basis.writes && !readsAll(basis.writes.part, ref)) draft.value.stale = true;
  }
  return { uncertain, inferred };
}

/** Puts the work item's row where the change has it, takes it from where it had it, and marks what is to be read again. */
function placeRows(making: Making, parts: readonly PagePart[], uncertain: ReadonlySet<string>) {
  const { draft, change, context, basis, superseded } = making;
  const order = context.query.order_by ?? "-created_at";
  for (const part of parts) {
    const { rows } = groupAt(draft.value, part) ?? draft.group(part);
    const ref = partCounter(part);
    if (superseded(ref)) continue;
    const next = issueMembership(change.after, context, ref);
    const { old, told } = basis.listed(ref, next);
    const affected = old !== false || next !== false || rows.some((row) => row.id === change.id);
    if ((!told || old === undefined || next === undefined) && affected) {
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
      key: issueSortKey(change.after, order, context.catalog),
      updatedAt: change.after.updated_at,
    });
    const drop = change.drop && samePlace(change.drop, part);
    if (drop) group.boundary = farther(group.boundary, row, context);
    if (drop || group.nextCursor === null || (group.boundary && compareRows(row, group.boundary, order) <= 0))
      group.rows = sorted([...group.rows, row], context);
  }
}

/** Makes a change of a work item in a list: its counts, then its rows, by what the basis tells of it before. */
export function applyGroupChange(
  value: PagedGroups,
  change: ConfirmedIssueChange,
  context: ListContext,
  basis: ChangeBasis
): GroupChangeResult {
  const unchanged = { value, verifyIds: [] };
  if (context.scope === "project" && context.empty) return unchanged;
  const before = beforeIssue(change.beforeSnapshot);
  // Workspace is immutable on an issue. A foreign confirmation cannot affect
  // this cross-project scope even when its frozen before snapshot was unavailable.
  const scopedIssue = change.after ?? before;
  if (context.scope !== "project" && scopedIssue && scopedIssue.workspace_id !== context.workspaceID) return unchanged;
  const source = counterSources(value);
  const superseded = (ref: CounterRef) => !!basis.superseded?.(source(ref));
  if (counters(value).every(superseded)) return unchanged;
  const draft = new GroupsDraft(value);
  if (!basis.writes)
    addParts(draft, [
      ...issueParts(before, context),
      ...issueParts(change.after, context),
      ...(change.drop ? [change.drop] : []),
    ]);
  const { resetCounters, rowParts: parts } = basis.writes ?? {
    resetCounters: counters(draft.value),
    rowParts: rowParts(draft.value),
  };
  const making: Making = { draft, change, before, context, basis, source, superseded };
  const { uncertain, inferred } = adjustCounters(making, resetCounters);
  placeRows(making, parts, uncertain);
  return { value: draft.value, verifyIds: inferred ? [change.id] : [] };
}

/** Makes a change that nerve has confirmed in what the list holds, by the reads that it holds and those of heldSources. */
export function confirmGroups(
  value: PagedGroups,
  change: ConfirmedIssueChange,
  context: ListContext,
  heldSources: ReadonlySet<number> = new Set()
): GroupChangeResult {
  return applyGroupChange(value, change, context, {
    superseded: counterSupersedes(change),
    counted: countedBy(value, change, (ref, evidence) =>
      priorCounterMembership(evidence, change, context, ref, heldSources)
    ),
    listed: (ref) => ({ old: priorRowMembership(counterRows(value, ref), change, context, ref), told: true }),
  });
}
