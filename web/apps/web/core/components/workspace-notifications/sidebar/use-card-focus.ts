/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useCallback, useRef } from "react";
import type { RefObject } from "react";
import { useLeavingFocus } from "@/hooks/use-leaving-focus";

/** The list's region, and what its cards say of the focus (useCardFocus). */
type CardFocus = {
  /** The element of the list there whatever it shows, cards or none: the focus's place once no card is left. */
  region: RefObject<HTMLDivElement | null>;
  /** Says the card of the notification id names holds the focus: its element's onFocus. */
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
 * notification.not_found. A card holds the focus while it or anything it opened has it, its snooze menu and its dialog
 * too (React's tree, through their portals), until it goes elsewhere; losing it to nothing does not end its holding it.
 * A card's place is its main button, its first. What was pressed keeps the focus while its change is out, and the card
 * having stayed. ids are the cards shown, in order; the list names each card's element by its notification
 * (data-notification-id).
 */
export function useCardFocus(ids: readonly string[]): CardFocus {
  const region = useRef<HTMLDivElement>(null);
  const land = useCallback((id: string | undefined) => {
    const card =
      id === undefined ? null : region.current?.querySelector<HTMLElement>(`[data-notification-id="${id}"] button`);
    (card ?? region.current)?.focus();
  }, []);
  const { hold, lost } = useLeavingFocus(ids, land);
  return { region, focusIn: hold, focusOut: lost };
}
