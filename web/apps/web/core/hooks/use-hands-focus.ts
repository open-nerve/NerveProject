/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useCallback, useLayoutEffect, useRef, type RefCallback } from "react";
import { handFocus } from "@/lib/focus";

/**
 * The ref of what leaves the page as it is used, a button or the row it is in: the focus in it goes on to what to gives
 * (handFocus). Lost, it would be at the page's start, for whoever works by the keyboard.
 */
export function useHandsFocus(to: () => Element | null | undefined, options?: FocusOptions): RefCallback<Element> {
  const onward = useRef({ to, options });
  useLayoutEffect(() => {
    onward.current = { to, options };
  }, [to, options]);
  // a ref is let go of before its element leaves the page, and the focus with it
  return useCallback(
    (leaves) => () => {
      const at = document.activeElement;
      if (at && leaves?.contains(at)) handFocus(at, () => onward.current.to(), onward.current.options);
    },
    []
  );
}
