/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useEffect, useRef } from "react";
import { isFocusLost } from "@/lib/focus";

/**
 * Where the focus goes as an entry of a list that holds it leaves the list, such as by its own command: to the next
 * entry, else the previous, else the list itself, never to the page's body. An entry holds the focus from when the
 * list says so (hold), and still once it lost it to nothing (the body: a control disabled, or removed with its entry);
 * lost to something, no entry holds it (lost). Once the entry has left, nothing having the focus, land is given the
 * entry that is to have it, none for the list, a microtask after the commit: after Headless UI gives the focus back
 * as a dialog unmounts. An entry that stays keeps the focus; another entry leaving moves it not. ids are the entries
 * shown, in order; land is the same from one render to the next.
 */
export function useLeavingFocus(ids: readonly string[], land: (id: string | undefined) => void) {
  const holder = useRef<string | undefined>(undefined);
  /** The entries as the list last showed them. */
  const shown = useRef<readonly string[]>(ids);
  const order = ids.join(" ");
  useEffect(() => {
    const before = shown.current;
    const now = order === "" ? [] : order.split(" ");
    shown.current = now;
    const left = holder.current;
    if (left === undefined || now.includes(left)) return;
    holder.current = undefined;
    // the focus went elsewhere after the entry lost it to nothing: it stays there
    if (!isFocusLost()) return;
    const at = before.indexOf(left);
    const staying = (id: string) => now.includes(id);
    const next = before.slice(at + 1).find(staying) ?? before.slice(0, Math.max(at, 0)).toReversed().find(staying);
    queueMicrotask(() => land(next));
  }, [order, land]);
  return {
    /** Says which entry has the focus now; none for anything else of the list. */
    hold: (id: string | undefined) => {
      holder.current = id;
    },
    /** Says an entry lost the focus to to: its element's onBlur, by its relatedTarget (null: to nothing). */
    lost: (to: EventTarget | null) => {
      if (to !== null) holder.current = undefined;
    },
  };
}
