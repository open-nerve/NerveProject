/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useTranslation } from "@nerve/i18n";
import { Button } from "@nerve/propel/button";
// hooks
import { useRefusalMessage } from "@/hooks/use-refusal-toast";

type Props = {
  /** nerve's refusal of the read, or why nerve could not be reached. */
  error: unknown;
  /** Reads again what failed. */
  onRetry: () => void;
};

/**
 * The one line above what a page shows that says a read of it failed: what is there stays, as it was read before or
 * without what the read was to give; why, in the page's language, and a retry.
 */
export function RereadFailure({ error, onRetry }: Props) {
  const { t } = useTranslation();
  const refusalMessage = useRefusalMessage();
  return (
    <div
      role="alert"
      className="flex w-full flex-shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b border-subtle bg-layer-1 px-4 py-2 text-13 text-secondary"
    >
      <span>{t("common.reread_failed")}</span>
      <span>{refusalMessage(error)}</span>
      <Button variant="secondary" size="sm" onClick={onRetry}>
        {t("common.retry")}
      </Button>
    </div>
  );
}
