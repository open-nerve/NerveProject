/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useCallback, useRef, type FocusEvent } from "react";
import { useLeavingFocus } from "@/hooks/use-leaving-focus";

/**
 * Where the focus goes as a row of work items below a work item's description leaves its list (useLeavingFocus): to the
 * options of the next row, else of the one before it, else, none shown, to the first control the list has instead. ids
 * are the work items of the rows shown, from the top down; a row whose dialog is open is among them until it is closed.
 * What it returns is for the element around the rows and what they open. The last row takes the section with it, and the
 * focus is the section's to give (WidgetSection).
 */
export function useLeavingRows(ids: readonly string[]) {
  const list = useRef<HTMLDivElement>(null);
  const land = useCallback((id: string | undefined) => {
    const options =
      id === undefined
        ? null
        : list.current?.querySelector<HTMLElement>(`[data-issue-id="${id}"] button[aria-haspopup="menu"]`);
    (options ?? list.current?.querySelector<HTMLElement>("button"))?.focus();
  }, []);
  const { hold, lost } = useLeavingFocus(ids, land);
  /** The row the focus was in last: whose is a dialog or a menu that opens outside the list. */
  const row = useRef<string | undefined>(undefined);
  return {
    ref: list,
    onFocus: ({ target }: FocusEvent) => {
      if (list.current?.contains(target))
        row.current = target.closest("[data-issue-id]")?.getAttribute("data-issue-id") ?? undefined;
      hold(row.current);
    },
    onBlur: ({ relatedTarget }: FocusEvent) => lost(relatedTarget),
  };
}
