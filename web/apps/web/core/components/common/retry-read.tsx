/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "@nerve/i18n";
import { Button } from "@nerve/propel/button";
import { handFocus, type Onward } from "@/lib/focus";

type Props = {
  /** Reads again what failed; settles once nerve has answered, or has not. */
  onRetry: () => Promise<unknown>;
  /** Where the focus goes once a list's next page, which it reads, is in; else to what stands in the alert's place. */
  onward?: Onward;
};

/** What stands, once alert is gone, in its place: what was read, or its parent where that is nothing; or its retry. */
function inPlaceOf(alert: Element) {
  const { parentElement: parent, previousElementSibling: before } = alert;
  return () => {
    const place = (before?.isConnected ? before.nextElementSibling : parent?.firstElementChild) ?? parent;
    return (place?.matches('[role="alert"]') && place.querySelector("button")) || place;
  };
}

/**
 * The retry of a read that failed, within the alert that says why: it says that the read is out, and, as that fails too,
 * how many have, as the same reason twice would look like a press that did nothing. Its button stays in use meanwhile,
 * though a press does nothing: a disabled one would lose the keyboard's focus. As it goes, the read having answered, it
 * hands the focus on (handFocus): lost, it would be at the page's start, and a screen reader would say nothing.
 */
export function RetryRead({ onRetry, onward }: Props) {
  const { t } = useTranslation();
  const [isOut, setIsOut] = useState(false);
  const [tried, setTried] = useState(0);
  const button = useRef<HTMLButtonElement>(null);
  const next = useRef<ReturnType<Onward>>(undefined);
  // a layout effect's end comes before its element leaves the page, and the focus with it
  useLayoutEffect(() => {
    const it = button.current;
    return () => {
      const alert = it?.closest('[role="alert"]');
      if (!it || !alert || it !== document.activeElement) return;
      const inPlace = inPlaceOf(alert);
      handFocus(it, () => next.current?.() ?? inPlace());
    };
  }, []);
  const retry = async () => {
    if (isOut) return;
    setIsOut(true);
    next.current = onward?.();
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
