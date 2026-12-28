/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useCallback, useRef, useState } from "react";

/**
 * Requests sent one of a key at a time, as each row of a list sends its own: asked to send one while the last of its
 * key is out, it sends nothing. (A change that is to be made after the last one waits for its turn instead:
 * oneAtATime.) out, the keys that are, is for the page to show; isOut says it at once, for what may come before the
 * page has shown it, as an Escape or a second press. What may not be sent is told before send, not in its request: the
 * control shows itself busy from send on.
 */
export function useSendings() {
  const held = useRef(new Set<string>());
  const [out, setOut] = useState<ReadonlySet<string>>(new Set());
  const isOut = useCallback((key: string) => held.current.has(key), []);
  /**
   * Settles as request does, all that follows nerve's answer in it included, with what it gives; with nothing while
   * another of the key is out.
   */
  const send = useCallback(async <T>(key: string, request: () => Promise<T>): Promise<T | undefined> => {
    if (held.current.has(key)) return undefined;
    held.current.add(key);
    setOut(new Set(held.current));
    try {
      return await request();
    } finally {
      held.current.delete(key);
      setOut(new Set(held.current));
    }
  }, []);
  return { out, isOut, send };
}

/** A control, or a dialog, that sends one request at a time (useSendings). */
export function useSending() {
  const { out, isOut, send } = useSendings();
  return {
    sending: out.size > 0,
    isOut: useCallback(() => isOut(""), [isOut]),
    send: useCallback(<T>(request: () => Promise<T>) => send("", request), [send]),
  };
}
