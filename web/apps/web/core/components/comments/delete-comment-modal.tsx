/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { IssueComment } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
import type { TCommentsOperations } from "@nerve/types";
import { AlertModalCore } from "@nerve/ui";
import { useIssueDetail, useOptionalIssueDetailModals } from "@/hooks/store/use-issue-detail";
import { useIssueDetailInput } from "@/hooks/use-issue-detail-input";
import { COMPOSER } from "../issues/detail-input-state";

type Props = {
  comment: IssueComment;
  isOpen: boolean;
  onClose: () => void;
  /** Deletes the comment and says nerve's refusal; settles once the page has followed nerve's answer. */
  remove: TCommentsOperations["removeComment"];
};

/**
 * Asks before a comment is deleted. Busy, and not to be dismissed, while the deletion is out. Refused, it stays, its
 * buttons enabled again. It has no closing of its own for a deletion nerve made: that takes the comment out of the
 * store, and the comment's card, this dialog with it, shows it no more before the answer is followed; so does a
 * comment, or a session, gone meanwhile.
 */
export function DeleteCommentModal({ comment, isOpen, onClose, remove }: Props) {
  const { t } = useTranslation();
  const { getCommentById } = useIssueDetail().comment;
  const detail = useIssueDetailInput();
  const modals = useOptionalIssueDetailModals();
  const sending = useRef(false);
  const [busy, setBusy] = useState(false);
  const { id, issue_id: issueId } = comment;
  // A peek leaves an Escape, and a press outside it, to the dialogs its modals hold.
  useLayoutEffect(() => (isOpen ? modals?.retainContentDialog() : undefined), [isOpen, modals]);
  useEffect(
    () => () => {
      if (!sending.current || getCommentById(issueId, id)) return;
      detail?.returnFocus(COMPOSER);
      detail?.dialogLeft();
    },
    [detail, getCommentById, issueId, id]
  );

  const submit = async () => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    await remove(id);
    sending.current = false;
    setBusy(false);
  };

  return (
    <AlertModalCore
      handleClose={onClose}
      handleSubmit={() => void submit()}
      isSubmitting={busy}
      isOpen={isOpen}
      title={t("issue.comments.remove.title")}
      content={t("issue.comments.remove.body")}
      primaryButtonText={{ default: t("delete"), loading: t("deleting") }}
      secondaryButtonText={t("cancel")}
    />
  );
}
