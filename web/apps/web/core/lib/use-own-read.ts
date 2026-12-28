/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useEffect, useState } from "react";
import type { SWRResponse } from "swr";

/** What a read passes useSessionSWR for useOwnRead to make it: neither its mount nor a reconnect reads. */
export const OWN_READ = { revalidateOnMount: false, revalidateOnReconnect: false } as const;

/**
 * Makes a read that is each mount's own: one that decides what the page draws, or starts the input it keeps. An answer
 * SWR still holds from an earlier mount is not this one's, however lately it came, so the read is made with mutate,
 * which joins no earlier request and settles once SWR holds the answer. answered says that this mount's own read has
 * come back, whether nerve gave it or refused; settled, that no later one is out either, as by a retry. Nothing is
 * read while reads is false.
 */
export function useOwnRead({ mutate, isValidating }: Pick<SWRResponse, "mutate" | "isValidating">, reads = true) {
  const [answered, setAnswered] = useState(false);
  useEffect(() => {
    if (!reads) return;
    let mounted = true;
    void mutate().finally(() => {
      if (mounted) setAnswered(true);
    });
    return () => {
      mounted = false;
    };
  }, [reads, mutate]);
  return { answered, settled: answered && !isValidating };
}
