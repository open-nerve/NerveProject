/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useState } from "react";
import { useTranslation } from "@nerve/i18n";
import { useSending } from "@/hooks/use-sending";
import { errorMessageKey } from "@/lib/error-messages";
import type { RetainedForm } from "@/hooks/issue-detail/detail-input-state";
export function CommentInputFeedback({
  value,
  current,
  verify,
  verified,
  allowResend,
}: {
  value: RetainedForm;
  current(): boolean;
  verify(): Promise<unknown>;
  verified(): void;
  allowResend(): void;
}) {
  const { t } = useTranslation();
  const { sending: reading, send } = useSending();
  const [error, setError] = useState<unknown>();
  const read = async () => {
    if (!current()) return;
    setError(undefined);
    try {
      await verify();
      if (current()) verified();
    } catch (reason) {
      if (current()) setError(reason);
    }
  };
  return (
    <>
      {value.error !== undefined && <p role="alert">{t(errorMessageKey(value.error))}</p>}
      {value.unknown && (
        <div role="status" className="space-x-2">
          <p>{t("content_files.comment.unknown")}</p>
          <button type="button" disabled={reading} onClick={() => void send(read)}>
            {t("content_files.comment.verify")}
          </button>
          {value.verified && (
            <button type="button" disabled={reading} onClick={allowResend}>
              {t("content_files.comment.allow_resend")}
            </button>
          )}
        </div>
      )}
      {error !== undefined && <p role="alert">{t(errorMessageKey(error))}</p>}
    </>
  );
}
