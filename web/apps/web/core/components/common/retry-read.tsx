/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "@nerve/i18n";
import { Button } from "@nerve/propel/button";

type Props = {
  /** Reads again what failed; settles once nerve has answered, or has not. */
  onRetry: () => Promise<unknown>;
};

/**
 * Gives the focus, once nothing has it, to what stands then in the place of the alert that is going: what was read, its
 * parent where that is nothing, or the next alert's own retry. What is focused is no stop of the keyboard's after.
 */
function handOver(alert: Element) {
  const { parentElement: parent, previousElementSibling: before } = alert;
  queueMicrotask(() => {
    if (!parent || document.activeElement !== document.body) return;
    const place = (before?.isConnected ? before.nextElementSibling : parent.firstElementChild) ?? parent;
    const next = (place.matches('[role="alert"]') && place.querySelector("button")) || place;
    if (!(next instanceof HTMLElement)) return;
    if (next.tabIndex < 0 && !next.hasAttribute("tabindex")) {
      next.tabIndex = -1;
      next.addEventListener("blur", () => next.removeAttribute("tabindex"), { once: true });
    }
    next.focus({ preventScroll: true });
  });
}

/**
 * The retry of a read that failed, within the alert that says why: it says that the read is out, and, as that fails too,
 * how many have, as the same reason twice would look like a press that did nothing. Its button stays in use meanwhile,
 * though a press does nothing: a disabled one would lose the keyboard's focus. As it goes, the read having answered, it
 * hands the focus on (handOver): lost, it would be at the page's start, and a screen reader would say nothing.
 */
export function RetryRead({ onRetry }: Props) {
  const { t } = useTranslation();
  const [isOut, setIsOut] = useState(false);
  const [tried, setTried] = useState(0);
  const button = useRef<HTMLButtonElement>(null);
  // a layout effect's end comes before its element leaves the page, and the focus with it
  useLayoutEffect(() => {
    const it = button.current;
    return () => {
      const alert = it === document.activeElement && it?.closest('[role="alert"]');
      if (alert) handOver(alert);
    };
  }, []);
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
        ref={button}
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
