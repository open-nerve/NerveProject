/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useEffect, type RefObject } from "react";

/**
 * Calls onPress when the pointer is pressed outside what ref holds, but for what of it spares says: elements that ref's
 * own opened, or that open it.
 */
export function usePressOutside(
  ref: RefObject<HTMLElement | null>,
  onPress: () => void,
  spares: (target: HTMLElement, own: HTMLElement) => boolean
) {
  useEffect(() => {
    const handlePress = ({ target }: MouseEvent) => {
      const own = ref.current;
      if (!own || !(target instanceof HTMLElement) || own.contains(target) || spares(target, own)) return;
      onPress();
    };
    document.addEventListener("mousedown", handlePress);
    return () => document.removeEventListener("mousedown", handlePress);
  }, [ref, onPress, spares]);
}

/** Whether target is the element of the id, or in it. */
export const isWithin = (target: HTMLElement, id: string) => target.closest(`[id="${id}"]`) !== null;
