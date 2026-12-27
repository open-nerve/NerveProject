/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useCallback, useEffect, useRef } from "react";
import type { RefObject } from "react";
import { useLeavingFocus } from "@/hooks/use-leaving-focus";
import { controlOf, isFocusLost } from "@/lib/focus";

/** The list's region, and what its cards say of the focus (useCardFocus). */
type CardFocus = {
  /** The element of the list there whatever it shows, cards or none: the focus's place once no card is left. */
  region: RefObject<HTMLDivElement | null>;
  /**
   * Says the card of the notification id names holds the focus, which element has: its element's onFocus. The control
   * it is, or the button of the menu it is in (controlOf), has the focus back.
   */
  focusIn: (id: string, element: EventTarget) => void;
  /**
   * Says an element of a card lost the focus to to (null: to nothing): a card's element's onBlur. Lost to something, no
   * card holds it; lost to nothing, the card holds it still.
   */
  focusOut: (to: EventTarget | null) => void;
};

/**
 * The focus of the notifications page's cards (P4 spec 2.6, R16, R25), as a card that holds it leaves the list
 * (useLeavingFocus), by its own archive or snooze, preset or custom, which the view no longer lists, or by nerve's
 * notification.not_found, and as it stays. A card holds the focus while it or anything it opened has it, its snooze
 * menu and its dialog too (React's tree, through their portals), until it goes elsewhere. Losing it to nothing does not
 * end its holding it: a control disabled while its change is out, which a browser blurs (Chromium and Firefox, WebKit
 * when it was pressed from the keyboard), the card's actions and its dialog's submit button; the snooze menu, which
 * goes with the focus as a preset is chosen, its button disabled by then, so that Headless UI cannot give it back. The
 * submit button's blur reaches the list after the dialog has the focus again (keepFocusIn, a microtask that a browser
 * runs between an event's listeners, jsdom after). A card's place is its main button, its first. The card having
 * stayed (a read change, R8; a refusal), the control that had the focus last, or the button of the menu it was in, has
 * it back once it is enabled again while nothing has it (O4): a preset chosen by the keyboard or by the pointer (whose
 * press focuses the item, never the menu's button) gives it back to the snooze menu's button. ids are the cards shown,
 * in order; the list names each card's element by its notification (data-notification-id).
 */
export function useCardFocus(ids: readonly string[]): CardFocus {
  const region = useRef<HTMLDivElement>(null);
  /**
   * The control that had the focus last (controlOf), and the watch by which it has it back once it is enabled again
   * while nothing has it.
   */
  const returning = useRef<{ control: HTMLElement; watch: MutationObserver } | undefined>(undefined);
  const stopReturning = () => {
    returning.current?.watch.disconnect();
    returning.current = undefined;
  };
  useEffect(() => stopReturning, []);
  const order = ids.join(" ");
  useEffect(() => {
    // the control watched has gone with its card, whichever card holds the focus now: it is watched no more
    if (returning.current?.control.isConnected === false) stopReturning();
  }, [order]);
  const land = useCallback((id: string | undefined) => {
    const card =
      id === undefined ? null : region.current?.querySelector<HTMLElement>(`[data-notification-id="${id}"] button`);
    (card ?? region.current)?.focus();
  }, []);
  const { hold, lost } = useLeavingFocus(ids, land);
  return {
    region,
    focusIn: (id, element) => {
      hold(id);
      const control = element instanceof HTMLElement ? controlOf(element) : null;
      if (control === null) return;
      stopReturning();
      const watch = new MutationObserver(() => {
        if (!control.matches(":disabled") && control.isConnected && isFocusLost()) control.focus();
      });
      watch.observe(control, { attributes: true, attributeFilter: ["disabled"] });
      returning.current = { control, watch };
    },
    focusOut: lost,
  };
}
