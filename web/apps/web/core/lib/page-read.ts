/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { SWRResponse } from "swr";

/** What a page says of one of its reads: why it failed, while it did, and the read again. */
export type PageRead = Pick<SWRResponse, "error" | "mutate">;

/**
 * What a page says of read, for one who hands it on: taken from it as the hook that makes the read runs, as SWR draws a
 * component again only for what it has asked of the answer.
 */
export const pageRead = ({ error, mutate }: PageRead): PageRead => ({ error, mutate });

/** The reads that have given nothing yet: one that failed as it read again has, and what it gave stays. */
export const unanswered = <T extends PageRead & { data?: unknown }>(reads: readonly T[]) =>
  reads.filter((read) => read.data === undefined);

/** Why the first of reads that failed did, and the read again of each that did; none while none did. */
export function failureOf(reads: readonly (PageRead | undefined)[]): { error: unknown; retry: () => void } | undefined {
  const failed = reads.filter((read) => read?.error !== undefined);
  if (failed.length === 0) return undefined;
  return { error: failed[0]?.error, retry: () => failed.forEach((read) => void read?.mutate()) };
}
