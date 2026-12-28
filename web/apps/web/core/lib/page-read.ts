/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { isDenied } from "./api-error";

/** What a page says of one of its reads: why it failed, while it did, and the read again; SWR's response is one. */
export type PageRead = {
  error?: unknown;
  mutate: () => Promise<unknown>;
  /** What it has given so far, where that matters (ReadGate's whole). */
  data?: unknown;
  /** It is of one thing among what is held, a work item of a list: refused, the rest stays. */
  ofOne?: boolean;
};

/**
 * What a page says of read, for one who hands it on: taken from it as the hook that makes the read runs, as SWR draws a
 * component again only for what it has asked of the answer.
 */
export const pageRead = ({ error, mutate }: PageRead): PageRead => ({ error, mutate });

export type PageReadFailure = {
  /** Why it failed. */
  error: unknown;
  /** Whether nerve refused what is held: it is not the caller's to see any more, or is not there. */
  denied: boolean;
  /** Reads again each that failed; settles as they do. None where nerve refused, which that does not change. */
  retry?: () => Promise<unknown>;
};

/** Why the reads that failed did, a refusal of what is held before any other; none while none did. */
export function failureOf(reads: readonly (PageRead | undefined)[]): PageReadFailure | undefined {
  const failed = reads.filter((read) => read !== undefined && read.error !== undefined) as PageRead[];
  if (failed.length === 0) return undefined;
  const denied = failed.find((read) => !read.ofOne && isDenied(read.error));
  return {
    error: (denied ?? failed[0])?.error,
    denied: denied !== undefined,
    retry: denied ? undefined : () => Promise.allSettled(failed.map((read) => read.mutate())),
  };
}
