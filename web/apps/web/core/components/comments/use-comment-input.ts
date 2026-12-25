/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useCallback, useLayoutEffect, useMemo } from "react";
import { isRefusal } from "@/lib/api-error";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { useIssueDetailForm } from "@/hooks/use-issue-detail-input";
import { isEdited, type RetainedForm } from "../issues/detail-input-state";
/** An input the user has not changed goes over to a new base; a changed one keeps its own, for the user to settle. */
const rebased = (value: RetainedForm | undefined, baseHTML: string): RetainedForm =>
  value && isEdited(value) ? value : { ...(value ?? { attachmentIDs: [], revision: 0 }), html: baseHTML, baseHTML };
/**
 * The input of a comment being written (key is COMPOSER), or of the edit of the comment whose ID key is. The host of
 * the details keeps the only copy: nerve may answer what one body sent when another draws it. The caller, an observer,
 * puts in its editor what the input becomes; it keeps its own canonical view and command guards.
 */
export function useCommentInput(key: string, baseHTML: string) {
  const kept = useIssueDetailForm(key);
  /** As it is now, not as a render had it: a callback an editor holds may be an earlier render's. */
  const read = useCallback(() => rebased(kept.read(), baseHTML), [kept, baseHTML]);
  const update = useCallback(
    (change: (previous: RetainedForm) => RetainedForm) => kept.store(change(read())),
    [kept, read]
  );
  const change = (html: string) =>
    update((previous) => ({ ...previous, html, revision: previous.revision + 1, error: undefined }));
  const attachments = useMemo(
    () => ({
      ids: () => read().attachmentIDs,
      select: (attachmentIDs: string[]) =>
        update((previous) => ({ ...previous, attachmentIDs, revision: previous.revision + 1 })),
    }),
    [read, update]
  );
  /** Ends the input with html, as nerve has it. */
  const end = (html: string) =>
    update(({ revision }) => ({ html, baseHTML: html, attachmentIDs: [], revision: revision + 1, editing: false }));
  /**
   * Sends the input by request, which calls confirm, with what the input is to be then, once nerve has it. What the
   * user has written on since stays, on what nerve has now; an input ended and begun again since is another, which the
   * answer is not about.
   */
  const send = async <T>(request: (confirm: (html: string) => void) => Promise<T>): Promise<T> => {
    update((previous) => ({ ...previous, unknown: true, verified: false, error: undefined }));
    const { revision } = read();
    const settle = (outcome: Partial<RetainedForm>) =>
      update((previous) =>
        previous.unknown ? { ...previous, unknown: false, verified: false, ...outcome } : previous
      );
    try {
      return await kept.send((arrived) =>
        request((html) => {
          if (read().revision === revision) end(html);
          else settle({ baseHTML: html });
          arrived();
        })
      );
    } catch (error) {
      if (!(error instanceof SessionChangedError)) settle({ error, unknown: !isRefusal(error) });
      throw error;
    }
  };
  const value = read();
  return {
    value,
    change,
    edited: () => isEdited(read()),
    attachments,
    send,
    end,
    conflict: isEdited(value) && baseHTML !== value.baseHTML && value.html !== baseHTML,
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
  const kept = useIssueDetailForm(key);
  useLayoutEffect(() => {
    if (!awaiting) return;
    kept.awaitFiles(true);
    return () => kept.awaitFiles(false);
  }, [kept, awaiting]);
}
