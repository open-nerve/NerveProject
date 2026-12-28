/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useEffect, useRef, type RefObject } from "react";
import { useCommandState } from "cmdk";
// nerve imports
import { isComposing } from "@nerve/utils";

/** Where the selection begins among the rows shown, and whether the person has moved it since. */
export type SelectionStart = {
  /** The command he came back to from its page; the first of the rows where there is none. */
  command?: string;
  moved: boolean;
};

/** Whether cmdk moves its selection at the key: these four, and with Ctrl n, j and p. */
const moves = ({ key, ctrlKey }: KeyboardEvent) =>
  ["ArrowDown", "ArrowUp", "Home", "End"].includes(key) || (ctrlKey && ["n", "j", "p"].includes(key));

const ROWS = '[cmdk-item]:not([aria-disabled="true"])';
/** The row the selection begins on, of those that may be chosen in the list that holds mark. */
function startRow(mark: Element | null, { command }: SelectionStart): HTMLElement | undefined {
  const rows = [...(mark?.closest("[cmdk-list]")?.querySelectorAll<HTMLElement>(ROWS) ?? [])];
  return rows.find((row) => command !== undefined && row.dataset.command === command) ?? rows[0];
}

type Props = {
  start: RefObject<SelectionStart>;
  /** What the rows are of: the selection begins again as it changes. */
  shows: string;
};

/**
 * Keeps the selection on the row it begins on until the person moves it. cmdk only selects the first row of a list that
 * has none selected: it keeps the row chosen, which no command's page has, so Enter there chooses nothing; and it keeps
 * a row as others come above it (the commands of what the page shows, once that is read), so Enter runs what is not the
 * first.
 */
export function KeepSelectionAtStart({ start, shows }: Props) {
  const mark = useRef<HTMLSpanElement>(null);
  // cmdk says when its rows have come, gone or been put in order
  const value = useCommandState(() => startRow(mark.current, start.current)?.dataset.value);

  useEffect(() => {
    const row = startRow(mark.current, start.current);
    if (!row || start.current.moved) return;
    // as the pointer coming to it selects it: cmdk has no other way for a row that no key leads to
    row.dispatchEvent(new MouseEvent("pointermove", { bubbles: true }));
    start.current.moved = false;
    row.scrollIntoView({ block: "nearest" });
  }, [start, value, shows]);

  useEffect(() => {
    // the keys that cmdk hears: of a search outside it, those alone that the search hands on to it
    const root = mark.current?.closest("[cmdk-root]");
    const pointed = (event: Event) => {
      if (event.target instanceof Element && event.target.closest(ROWS)) start.current.moved = true;
    };
    const pressed = (event: Event) => {
      if (event instanceof KeyboardEvent && !isComposing(event) && moves(event)) start.current.moved = true;
    };
    root?.addEventListener("pointermove", pointed);
    root?.addEventListener("keydown", pressed);
    return () => {
      root?.removeEventListener("pointermove", pointed);
      root?.removeEventListener("keydown", pressed);
    };
  }, [start]);

  return <span ref={mark} hidden />;
}
