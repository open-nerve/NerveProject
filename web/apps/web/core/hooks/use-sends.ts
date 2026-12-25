/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useCallback, useRef, useState } from "react";

/**
 * What the controls of a component have on its way, by its target: the emoji of its reactions, the labels of a work
 * item. A target takes no other press until its own is over, and says so (sending); a press of any other is taken as it
 * comes, and has its turn from the queue it is sent through, a work item's writes.
 */
export function useSends() {
  const out = useRef<ReadonlySet<string>>(new Set());
  const [sending, setSending] = useState<ReadonlySet<string>>(new Set());
  const send = useCallback(async (target: string, request: () => Promise<unknown>): Promise<void> => {
    const set = (targets: string[]) => setSending((out.current = new Set(targets)));
    if (out.current.has(target)) return;
    set([...out.current, target]);
    try {
      await request();
    } finally {
      set([...out.current].filter((other) => other !== target));
    }
  }, []);
  return { sending, send };
}
