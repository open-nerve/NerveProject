/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useCallback, useLayoutEffect, useMemo } from "react";
import { isRefusal } from "@/lib/api-error";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { useIssueDetailForm } from "@/hooks/issue-detail/use-issue-detail-input";
import { isEdited, type RetainedForm } from "@/hooks/issue-detail/detail-input-state";
/** An input that holds nothing of the user's goes over to a new base; any other keeps its own, for the user to settle. */
const rebased = (value: RetainedForm | undefined, baseHTML: string, holdsFile: boolean): RetainedForm =>
  value && (holdsFile || isEdited(value))
    ? value
    : { ...(value ?? { attachmentIDs: [], revision: 0 }), html: baseHTML, baseHTML };
/**
 * The input of a comment being written (key is COMPOSER), or of the edit of the comment whose ID key is. The host of
 * the details keeps the only copy: nerve may answer what one body sent when another draws it. The caller, an observer,
 * puts in its editor what the input becomes; it keeps its own canonical view and command guards. With holdsFile the user
 * has given an image a file which is not there yet: that is his, though the words do not tell.
 */
export function useCommentInput(key: string, baseHTML: string, holdsFile = false) {
  const kept = useIssueDetailForm(key);
  /** As it is now, not as a render had it: a callback an editor holds may be an earlier render's. */
  const read = useCallback(() => rebased(kept.read(), baseHTML, holdsFile), [kept, baseHTML, holdsFile]);
  const update = useCallback(
    (change: (previous: RetainedForm) => RetainedForm) => kept.store(change(read())),
    [kept, read]
  );
  // the words as they were when he chose it: with none kept, those of a new base would take their place
  useLayoutEffect(() => {
    if (holdsFile) update((words) => words);
  }, [holdsFile, update]);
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
   * Sends the input by request, which calls confirm, with what the input is to be then, once nerve has it: what was
   * sent goes, its words unless the user has written on, its files. What the user has added since stays, on what nerve
   * has now. Told once how that went, the input hears no more of it, nor does one begun in its place, or sent again: a
   * failure of what follows, the read again, is not of what was sent. That nerve has it, the one begun in its place
   * hears all the same: it stands on it from then on, as on no change of another's.
   */
  const send = async (request: (confirm: (html: string) => void) => Promise<unknown>): Promise<void> => {
    const sent = {};
    let confirmed = false;
    update((previous) => ({ ...previous, sent, unknown: true, verified: false, error: undefined }));
    const { html: words, attachmentIDs: files } = read();
    const settle = (
      outcome: (now: RetainedForm) => Partial<RetainedForm>,
      another?: (now: RetainedForm) => Partial<RetainedForm>
    ) =>
      update((now) => ({
        ...now,
        ...(now.sent === sent ? { sent: undefined, unknown: false, verified: false, ...outcome(now) } : another?.(now)),
      }));
    try {
      await kept.send((arrived) =>
        request((html) => {
          confirmed = true;
          settle(
            (now) => ({
              html: now.html === words ? html : now.html,
              baseHTML: html,
              attachmentIDs: now.attachmentIDs.filter((id) => !files.includes(id)),
              revision: now.revision + 1,
              editing: now.editing && now.html !== words,
            }),
            (now) => ({ html: isEdited(now) ? now.html : html, baseHTML: html })
          );
          arrived();
        })
      );
    } catch (error) {
      if (confirmed) return;
      if (!(error instanceof SessionChangedError)) settle(() => ({ error, unknown: !isRefusal(error) }));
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
    conflict: (holdsFile || isEdited(value)) && baseHTML !== value.baseHTML && value.html !== baseHTML,
    verify: () => update((previous) => ({ ...previous, verified: true })),
    allowResend: () =>
      update((previous) =>
        previous.verified ? { ...previous, unknown: false, verified: false, error: undefined } : previous
      ),
    keep: () => update((previous) => ({ ...previous, baseHTML })),
  };
}
