/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useCallback, useRef, useState } from "react";

/**
 * A control, or a dialog, that sends one request at a time: asked to send while the last is out, it sends nothing. (A
 * change that is to be made after the last one waits for its turn instead: oneAtATime.) sending is for the page to
 * show; isOut says it at once, for what may come before the page has shown it, as an Escape or a second press. What
 * may not be sent is told before send, not in its request: the control shows itself busy from send on.
 */
export function useSending() {
  const out = useRef(false);
  const [sending, setSending] = useState(false);
  const isOut = useCallback(() => out.current, []);
  /**
   * Settles as request does, all that follows nerve's answer in it included, with what it gives; with nothing while
   * another is out.
   */
  const send = useCallback(async <T>(request: () => Promise<T>): Promise<T | undefined> => {
    if (out.current) return undefined;
    out.current = true;
    setSending(true);
    try {
      return await request();
    } finally {
      out.current = false;
      setSending(false);
    }
  }, []);
  return { sending, isOut, send };
}
