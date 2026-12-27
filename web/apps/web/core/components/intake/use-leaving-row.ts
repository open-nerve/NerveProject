/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { FocusEvent } from "react";
import { useLeavingFocus } from "@/hooks/use-leaving-focus";

/** The work item of the list's row that target is, or is in (its data-intake-row); none for anything else. */
const rowOf = (target: EventTarget | null): string | undefined =>
  (target instanceof Element ? target.closest("[data-intake-row]")?.getAttribute("data-intake-row") : null) ??
  undefined;

/**
 * Where the focus goes as a row of the intake page's list that has it leaves the list (useLeavingFocus; P5a spec 2.8,
 * R35): its work item gone from the tab by a change the page confirmed, such as a triage the user left by Back or
 * Forward while it was out (the selection's detail unmounted with its modal, and Headless UI gave the focus back to the
 * row pressed before). land is the page's landing: the row, else the list's region, or the detail's while the list is
 * hidden. ids are the rows shown, in order. What it returns are the handlers of the element around the list.
 */
export function useLeavingRow(ids: readonly string[], land: (id: string | undefined) => void) {
  const { hold, lost } = useLeavingFocus(ids, land);
  return {
    onFocus: (event: FocusEvent) => hold(rowOf(event.target)),
    onBlur: (event: FocusEvent) => lost(event.relatedTarget),
  };
}
