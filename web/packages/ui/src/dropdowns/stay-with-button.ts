/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useEffect, useLayoutEffect, useRef } from "react";

type Props = {
  button: HTMLElement | null;
  panel: HTMLElement | null;
  /** Has Popper place the panel again (usePopper's update). */
  update: (() => unknown) | null;
  /** Closes the panel; a Listbox gives none. */
  close?: () => void;
};

/**
 * A part of the page that is out of reach for itself, unlike isOutOfReach's: what a dialog holds back while it is open,
 * Headless UI hides from screen readers too, and the panel may have opened that dialog, and stays under it.
 */
const OUT_OF_REACH = '[inert]:not([aria-hidden="true"])';

/**
 * Rendered while a panel that Popper places is open. Popper hears of scrolling and of the window's size alone, and what
 * loads above the button moves it with neither: at each frame that finds the button elsewhere, or the panel of another
 * size, the panel is placed again. Once the button is out of reach with the part of the page it is in, a sidebar that
 * closes say, there is nothing left to stay with, and the panel closes.
 */
export function StayWithButton({ button, panel, update, close }: Props) {
  const latest = useRef({ update, close });
  useLayoutEffect(() => {
    latest.current = { update, close };
  });

  useEffect(() => {
    if (!button || !panel) return;
    const measured = () => {
      const { x, y, width, height } = button.getBoundingClientRect();
      const own = panel.getBoundingClientRect();
      return [x, y, width, height, own.width, own.height].join();
    };
    let placed = measured();
    const follow = () => {
      if (button.closest(OUT_OF_REACH)) {
        latest.current.close?.();
        return;
      }
      const now = measured();
      if (now !== placed) {
        placed = now;
        latest.current.update?.();
      }
      frame = requestAnimationFrame(follow);
    };
    let frame = requestAnimationFrame(follow);
    return () => cancelAnimationFrame(frame);
  }, [button, panel]);

  return null;
}
