/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useEffect } from "react";
import type { SWRResponse } from "swr";

type Read = Pick<SWRResponse, "data" | "error" | "isValidating" | "mutate">;

/** The read again of a read that was overtaken; none while there is nothing to read again. */
export type Reread = (() => Promise<unknown>) | undefined;

/**
 * The read again of read, once it has settled with nothing: a store's read that a newer one overtook gives none
 * (Reconciled), which SWR keeps as no data and no error. What the page decides by read would stay undecided: the newer
 * one is another reader's, and may have failed. settled says that the read is over (not validating, unless its reader
 * makes it itself: useOwnRead).
 */
export const rereadOvertaken = (read: Read, settled = !read.isValidating): Reread =>
  settled && read.data === undefined && read.error === undefined ? read.mutate : undefined;

/** Makes the read again of a read that was overtaken, its own then the newest. */
export function useReread(reread: Reread): void {
  useEffect(() => void reread?.(), [reread]);
}
