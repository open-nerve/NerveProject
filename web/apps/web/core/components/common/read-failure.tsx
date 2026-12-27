/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useTranslation } from "@nerve/i18n";
import { Button } from "@nerve/propel/button";
// hooks
import { useRefusalMessage } from "@/hooks/use-refusal-toast";

type Props = {
  /** nerve's refusal of a read, or why nerve could not be reached. */
  error: unknown;
  /** Reads again what failed. */
  onRetry: () => void;
};

/**
 * Why nerve could not read what a page or a preview shows, in the page's language, and a retry: a read that failed
 * never leaves the page waiting. Its readers today: cycles and modules, the planning pages' layout, notifications,
 * intake, project and workspace views (M7/P8 spec 2.4), and a workspace's members.
 */
export function ReadFailure({ error, onRetry }: Props) {
  const { t } = useTranslation();
  const refusalMessage = useRefusalMessage();
  return (
    <div role="alert" className="flex size-full flex-col items-center justify-center gap-3 text-13 text-secondary">
      <span>{refusalMessage(error)}</span>
      <Button variant="secondary" size="sm" onClick={onRetry}>
        {t("common.retry")}
      </Button>
    </div>
  );
}
