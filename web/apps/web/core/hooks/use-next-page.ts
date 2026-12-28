/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useLayoutEffect, useRef } from "react";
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
 * a screen reader then says; the button may be gone by then, after the last page. Without the page, it stays.
 */
export function useNextPage({ reading, load, onward }: Props) {
  const button = useRef<HTMLButtonElement>(null);
  const pressed = useRef<{ from: Element | null; to: ReturnType<Onward> }>(undefined);
  useLayoutEffect(() => {
    if (reading || !pressed.current) return;
    const { from, to } = pressed.current;
    pressed.current = undefined;
    handFocus(from, to);
  }, [reading]);
  return {
    ref: button,
    "aria-disabled": reading,
    onClick: () => {
      if (reading) return;
      pressed.current = { from: button.current, to: onward() };
      load();
    },
  };
}
