/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useCallback, useLayoutEffect, useRef, type MouseEvent } from "react";
import { handFocus, type Onward } from "@/lib/focus";

type Props = {
  /** Whether the list's next page is being read. */
  reading: boolean;
  /** Reads it. */
  load: () => void;
  /** Where the focus goes from the button once the page is in. */
  onward: Onward;
};

/**
 * The props of the button that reads a list's next page. It keeps the focus while the page is read, though a press does
 * nothing then: a disabled button would lose it. As the page is in, the focus goes on to the first row that came, which
 * a screen reader then says; the button may be gone by then, after the last page. Without the page, it stays. It goes
 * nowhere unless it is on the button: not from where its user has gone meanwhile, nor after a press that did not bring
 * it there, as the pointer's does not in Safari.
 */
export function useNextPage({ reading, load, onward }: Props) {
  const pressed = useRef<{ from: Element; to: ReturnType<Onward> }>(undefined);
  // a ref's end comes before its element leaves the page, and the focus with it
  const button = useCallback(
    (it: HTMLButtonElement) => () => {
      if (document.activeElement !== it) pressed.current = undefined;
    },
    []
  );
  useLayoutEffect(() => {
    if (reading || !pressed.current) return;
    const { from, to } = pressed.current;
    pressed.current = undefined;
    handFocus(from, to);
  }, [reading]);
  return {
    ref: button,
    "aria-disabled": reading,
    onClick: ({ currentTarget }: MouseEvent<HTMLButtonElement>) => {
      if (reading) return;
      pressed.current = { from: currentTarget, to: onward() };
      load();
    },
  };
}
