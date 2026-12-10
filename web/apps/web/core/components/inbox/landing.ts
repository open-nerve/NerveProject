/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { useLocation, useSearchParams } from "react-router";
import { drawnIsTheWindows } from "./address";

/** Where the intake page's selection leaves a work item for, and where the focus then lands (useIntakeLanding). */
export type IntakeLanding = {
  /** The list's region (the sidebar's), where the focus lands once the selection is cleared, the list shown. */
  list: RefObject<HTMLElement | null>;
  /** The detail's region around the work item selected (InboxContentRoot's), its place while the list is hidden. */
  detail: RefObject<HTMLElement | null>;
  /** The narrow page's button that shows the list, drawn while nothing is selected: its place then, the list hidden. */
  toggle: RefObject<HTMLButtonElement | null>;
  /**
   * Selects the work item to in place of from, or none (undefined), by a replace, while the window's address is still
   * the one the page drew as it gave this leave, and that one selects from; the focus then lands on to's row in the
   * list, or on the list, while the page shows the list, else on what the page shows instead (useIntakeLanding).
   */
  leave: (from: string, to: string | undefined) => void;
  /**
   * Gives the focus to the list's row of the work item id (its data-intake-row), else (none, or no such row) to the
   * list's region, while the page shows the list; while it hides it, to the detail's region around the work item
   * selected, else to the list's toggle: never to what the screen does not show.
   */
  land: (id: string | undefined) => void;
};

/**
 * What the intake page shows: whether its list is on the screen (a wide screen's, or a narrow screen's while shown),
 * and the first row of its list, which the page selects once nothing is.
 */
export type IntakeShown = { list: boolean; first: string | undefined };

/**
 * The selection's leaving a work item, as an action on it ends (P5a spec 2.6, 2.8, R14, R35): a triage nerve confirmed
 * (to the row after the one triaged, else before, as the triage began), a deletion, or a work item the page cannot show
 * (to none). Each is the page's own doing, not the user's: a replace, so that Back never returns to a work item the tab
 * no longer lists; and only while the address still selects the work item left, never over an address the user changed
 * meanwhile: the window's whole address, as the action ends, is still the one the page drew, and that one selects the
 * work item left (drawnIsTheWindows, M8 P4 spec §2.2, R9). The router draws a change of the address (Back, a row's
 * press, ↑ or ↓, a tab, a link) in a transition, after the window has it, and an action's end can come between the two
 * (H20 (page)); a replace then would overwrite the entry the user went to. A push or replace still pending (a link, a
 * row's press, a tab, ↑ or ↓, to a route whose loader or lazy module is not in yet) is in neither, unseen by the guard
 * (M8 P5 spec §2.11); a pending Back is in the window already. The address drawn is the one of the render
 * that gave the leave, whose search the replace's parameters start from (setSearchParams's, the same render's), never
 * one a later render left in a ref: the replace writes the parameters the page drew, proved the window's. A memory
 * router's address is never the window's: there it moves nothing. The focus goes with the selection, never to the
 * page's body nor to anything the screen does not show: once the page shows the selection, while the list is on the
 * screen, to its row (the list's link of the work item selected), else to the list's region (land); while the list is
 * hidden (a narrow screen, a row pressed), its row and its region off the screen, to the detail's region around the
 * work item selected, else, nothing selected nor to be, to the list's toggle; nothing selected but a first row the
 * page selects next, to that one's detail once shown, never to the toggle that selection removes. It lands a microtask
 * after the commit that shows it, after Headless UI gives the focus back to what had it as a dialog unmounts (a
 * microtask after that unmount's effects).
 */
export function useIntakeLanding(shown: IntakeShown): IntakeLanding {
  const [params, setParams] = useSearchParams();
  const { pathname, search } = useLocation();
  const selected = params.get("inboxIssueId") ?? undefined;
  const list = useRef<HTMLElement>(null);
  const detail = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  // what the page showed, as last shown, and the selection a leaving waits for
  const page = useRef(shown);
  const landing = useRef<{ to: string | undefined }>(undefined);
  useLayoutEffect(() => {
    page.current = shown;
  });
  const land = useCallback((id: string | undefined) => {
    const place = page.current.list
      ? ((id === undefined ? null : list.current?.querySelector<HTMLElement>(`[data-intake-row="${id}"]`)) ??
        list.current)
      : (detail.current ?? toggle.current);
    place?.focus();
  }, []);
  useEffect(() => {
    const awaited = landing.current;
    if (!awaited || awaited.to !== selected) return;
    const { list: listed, first } = page.current;
    // nothing selected, the list hidden: the page selects its first row next, whose detail the focus lands on then
    if (selected === undefined && !listed && first !== undefined) {
      landing.current = { to: first };
      return;
    }
    landing.current = undefined;
    queueMicrotask(() => land(selected));
  }, [selected, land]);
  const leave = useCallback(
    (from: string, to: string | undefined) => {
      // the address this render drew, the window's still and selecting from: else the user changed it, undrawn yet
      if (!drawnIsTheWindows({ pathname, search }) || selected !== from) return;
      landing.current = { to };
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          if (to === undefined) next.delete("inboxIssueId");
          else next.set("inboxIssueId", to);
          return next;
        },
        { replace: true }
      );
    },
    [pathname, search, selected, setParams]
  );
  return { list, detail, toggle, leave, land };
}
