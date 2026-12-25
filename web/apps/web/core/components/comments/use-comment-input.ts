/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api-error";
import { useIssueDetailInput } from "@/hooks/use-issue-detail-input";
import { isEdited, type RetainedForm } from "../issues/detail-input-state";
/** An input the user has not changed goes over to a new base; a changed one keeps its own, for the user to settle. */
const rebased = (value: RetainedForm, baseHTML: string): RetainedForm =>
  isEdited(value) ? value : { ...value, html: baseHTML, baseHTML };
/**
 * Pure input and outcome bookkeeping; callers retain their own canonical view and command guards. key is COMPOSER, or
 * the ID of the comment that the input edits.
 */
export function useCommentInput(key: string, baseHTML: string) {
  const retained = useIssueDetailInput()?.form(key);
  const [value, setValue] = useState<RetainedForm>(() =>
    rebased(retained?.read() ?? { html: baseHTML, baseHTML, attachmentIDs: [], revision: 0 }, baseHTML)
  );
  // The value is written by update alone: a render can be of the state before one that is still to be drawn.
  const latest = useRef({ retained, value });
  latest.current.retained = retained;
  // A body withdrawn since sent the input this one was drawn with, and nerve has it now: another is kept in its place.
  const superseded = (retained?.read() ?? latest.current.value).revision !== latest.current.value.revision;
  const update = useCallback((change: (previous: RetainedForm) => RetainedForm) => {
    const next = change(latest.current.value);
    latest.current.value = next;
    latest.current.retained?.store(next);
    setValue(next);
  }, []);
  const change = useCallback(
    (html: string) =>
      update((previous) => ({
        ...previous,
        html,
        revision: previous.revision + 1,
        error: undefined,
        rejectedRevision: undefined,
      })),
    [update]
  );
  /** Whether the user has changed the input, as it is now: a callback an editor holds may be an earlier render's. */
  const edited = useCallback(() => isEdited(latest.current.value), []);
  /** Takes an unedited input over to a new base; says whether it did, for the caller to show it. */
  const follow = useCallback(
    (base: string) => {
      const next = rebased(latest.current.value, base);
      if (next.baseHTML === latest.current.value.baseHTML) return false;
      update(() => next);
      return true;
    },
    [update]
  );
  const select = useCallback(
    (attachmentIDs: string[]) => update((previous) => ({ ...previous, attachmentIDs })),
    [update]
  );
  const failed = (error: unknown) =>
    update((previous) => ({
      ...previous,
      error,
      rejectedRevision: previous.revision,
      unknown: !(error instanceof ApiError && error.problem),
      verified: false,
    }));
  /**
   * Ends the input with html, as nerve has it. What the user has written on since is not this one's to end: the body
   * that sent it may be gone, and another draw the input.
   */
  const confirmed = (html = baseHTML) => {
    const mine = latest.current.value;
    if ((retained?.read() ?? mine).revision !== mine.revision) return;
    update(({ revision }) => ({
      html,
      baseHTML: html,
      attachmentIDs: [],
      revision: revision + 1,
      editing: false,
    }));
  };
  /**
   * Sends the input by request, which calls confirm with what the input is to be once nerve has it. The input kept
   * follows it until then, as the body that sends it may end before.
   */
  const send = <T>(request: (confirm: typeof confirmed) => Promise<T>): Promise<T> => {
    update((previous) => ({ ...previous, unknown: true, verified: false, error: undefined }));
    if (!retained) return request(confirmed);
    return retained.send((arrived) =>
      request((html) => {
        confirmed(html);
        arrived();
      })
    );
  };
  const conflict = isEdited(value) && baseHTML !== value.baseHTML && value.html !== baseHTML;
  return {
    value,
    superseded,
    change,
    edited,
    follow,
    select,
    send,
    failed,
    confirmed,
    conflict,
    verify: () => update((previous) => ({ ...previous, verified: true })),
    allowResend: () =>
      update((previous) =>
        previous.verified ? { ...previous, unknown: false, verified: false, error: undefined } : previous
      ),
    keep: () => update((previous) => ({ ...previous, baseHTML })),
  };
}
/** Has the input kept count the files on their way to it, which end with this body. */
export function useAwaitedFiles(key: string, awaiting: boolean) {
  const retained = useIssueDetailInput()?.form(key);
  useLayoutEffect(() => {
    if (!awaiting) return;
    retained?.awaitFiles(true);
    return () => retained?.awaitFiles(false);
  }, [retained, awaiting]);
}
