/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useState } from "react";
import { useTranslation } from "@nerve/i18n";
import { Button } from "@nerve/propel/button";

type Props = {
  /** Reads again what failed; settles once nerve has answered, or has not. */
  onRetry: () => Promise<unknown>;
};

/**
 * The retry of a read that failed, within what says why: it says that the read is out, and, as that fails too, how many
 * have, as the same reason twice would look like a press that did nothing. Its button stays in use meanwhile, though a
 * press does nothing: a disabled one would lose the keyboard's focus.
 */
export function RetryRead({ onRetry }: Props) {
  const { t } = useTranslation();
  const [isOut, setIsOut] = useState(false);
  const [tried, setTried] = useState(0);
  const retry = async () => {
    if (isOut) return;
    setIsOut(true);
    await onRetry().catch(() => undefined);
    setIsOut(false);
    setTried((times) => times + 1);
  };
  return (
    <>
      {isOut && <span>{t("common.reading_again")}</span>}
      {!isOut && tried > 0 && <span>{t("common.tried_again", { count: tried })}</span>}
      <Button
        variant="secondary"
        size="sm"
        aria-disabled={isOut}
        className="aria-disabled:cursor-default aria-disabled:text-disabled"
        onClick={() => void retry()}
      >
        {t("common.retry")}
      </Button>
    </>
  );
}
