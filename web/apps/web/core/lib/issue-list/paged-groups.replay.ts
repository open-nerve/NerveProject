/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import {
  answerTiming,
  confirmedMembership,
  pageEvidence,
  priorAnswerMembership,
  unmovedMembership,
} from "./paged-groups.evidence";
import type { Membership } from "./filter-words";
import type { ListContext, PageAnswer, PagedGroups } from "./paged-groups";
import { applyGroupChange, countedBy, type ConfirmedIssueChange, type GroupChangeResult } from "./paged-groups.changes";
import { counterKey, type CounterRef } from "./paged-groups.refs";

/** A change that the answer has already: the list has the work item as it is after it. */
const made = (next: Membership) => ({ old: next, told: true, inferred: false });

/**
 * Makes a change again on a read's answer. Whether nerve had made it by then, only the untouched answer tells. Where the
 * work item was before it, so does the answer, but for a change made again after another of the same work item: that has
 * moved it on from where the answer has it.
 */
export function replayGroups(
  value: PagedGroups,
  change: ConfirmedIssueChange,
  answer: PageAnswer,
  context: ListContext
): GroupChangeResult {
  const evidence = pageEvidence(answer);
  const timing = answerTiming(evidence, change, context);
  if (timing.phase === "newer") return { value, verifyIds: [] };
  const told = timing.phase === "before";
  const held = (ref: CounterRef) =>
    confirmedMembership(value.counterEvidence?.get(counterKey(ref)), change, context, ref) ??
    priorAnswerMembership(evidence, change, context, ref);
  const result = applyGroupChange(value, change, context, {
    ...(timing.phase === "after"
      ? { counted: (_ref, _evidence, next) => made(next), listed: (_ref, next) => made(next) }
      : {
          counted: countedBy(value, change, (ref, { read }) => ({
            old: read ? held(ref) : unmovedMembership(change, context, ref),
            told,
            inferred: false,
          })),
          listed: (ref) => ({ old: held(ref), told }),
        }),
    writes: answer.read.part === null ? undefined : answer.read,
  });
  if (timing.inferred && change.after) result.verifyIds = [change.id];
  return result;
}
