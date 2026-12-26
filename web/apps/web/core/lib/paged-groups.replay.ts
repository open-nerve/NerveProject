/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import {
  answerTiming,
  confirmedMembership,
  counterKey,
  pageEvidence,
  priorAnswerMembership,
} from "./paged-groups.evidence";
import {
  applyGroupChange,
  type ConfirmedIssueChange,
  type GroupChangeResult,
  type ListContext,
  type PageAnswer,
  type PagedGroups,
} from "./paged-groups";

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
  const result = applyGroupChange(value, change, context, {
    answer,
    phase: timing.phase,
    old: (ref) =>
      confirmedMembership(value.counterEvidence?.get(counterKey(ref)), change, context, ref) ??
      priorAnswerMembership(evidence, change, context, ref),
  });
  if (timing.inferred && change.after) result.verifyIds = [change.id];
  return result;
}
