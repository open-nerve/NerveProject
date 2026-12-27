/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useEffect } from "react";
import { useLocation } from "react-router";

/** What a user goes elsewhere with, besides the browser's own search, which takes the focus from the window. */
const LEAVING = ["wheel", "touchstart", "pointerdown", "keydown"];

/**
 * Whether the address names the element with this id, `#<id>`, which is then brought into view. What is above it may still
 * be on its way, and would push it out again: it is kept there until the user goes on.
 */
export function useHashTarget(id: string): boolean {
  const { hash } = useLocation();
  const isTarget = hash === `#${id}`;
  useEffect(() => {
    const element = isTarget ? document.getElementById(id) : null;
    if (!element) return;
    // It reports the first time, too. What scrolls is as high as the window, whatever is in it: that is observed itself.
    const observer = new ResizeObserver(() => element.scrollIntoView());
    for (let around: Element | null = element; around; around = around.parentElement)
      for (let above: Element | null = around; above; above = above.previousElementSibling) observer.observe(above);
    const left = new AbortController();
    const { signal } = left;
    signal.addEventListener("abort", () => observer.disconnect());
    const leave = () => left.abort();
    for (const event of LEAVING) window.addEventListener(event, leave, { capture: true, passive: true, signal });
    // Not captured, which would be that of any field.
    window.addEventListener("blur", leave, { signal });
    return leave;
  }, [id, isTarget]);
  return isTarget;
}
