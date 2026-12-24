/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { IssueDetailInputState } from "../issues/detail-input-state";

/**
 * What had the focus once the dialog of a comment nerve deleted was gone, by the detail that showed them: the detail
 * outlives its body, which the canonical re-read after the deletion withdraws, the dialog and the comment's card with
 * it.
 */
const left = new WeakMap<IssueDetailInputState, Element | null>();

/** Leaves the focus of a deleted comment's dialog, as it unmounts (an effect's cleanup), to the detail's composer. */
export function leaveDeletedFocus(detail: IssueDetailInputState): void {
  // A microtask after its own cleanup, which React runs after this caller's, Headless UI gives the focus back to what
  // had it before the dialog and is still there: with the body withdrawn, something outside it, such as the row behind a
  // peek or a link of the sidebar. The user did not choose that, so it is noted once Headless UI has.
  queueMicrotask(() => queueMicrotask(() => left.set(detail, document.activeElement)));
}

/**
 * Gives composer, as it mounts with the body shown again, the focus a deleted comment's dialog left; a control the
 * user has chosen meanwhile keeps it. The view stays where it is: the composer may be far from the comment.
 */
export function takeDeletedFocus(detail: IssueDetailInputState, composer: HTMLElement | null): void {
  if (!left.has(detail)) return;
  const unchosen = [left.get(detail), document.body, null];
  left.delete(detail);
  if (unchosen.includes(document.activeElement)) composer?.focus({ preventScroll: true });
}
