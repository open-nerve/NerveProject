/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { maxBy } from "lodash-es";
import type { ReconciledByKey } from "@/lib/reconciled";

/** A copy of an entity a store holds, and when nerve answered it (Reconciled.answeredAt). */
export type Copy<E> = { entity: E; answeredAt: number };

/** The rows of the entity id names in the lists held, of keys alone, given any: each with when nerve answered its list. */
export const rowsOf = <E extends { id: string }>(
  lists: ReconciledByKey<E[]>,
  id: string,
  keys: readonly string[] = lists.latest()
): Copy<E>[] =>
  keys.flatMap((key) => {
    const row = lists.get(key)?.find((listed) => listed.id === id);
    return row ? [{ entity: row, answeredAt: lists.answeredAt(key) }] : [];
  });

/** Of the copies a store holds of the entity id names, its rows and its own read, the one nerve answered last (v0 design 7.7). */
export const newestCopy = <E>(id: string, reads: ReconciledByKey<E | null>, rows: Copy<E>[]): Copy<E> | undefined => {
  const read = reads.get(id);
  return maxBy(read ? [...rows, { entity: read, answeredAt: reads.answeredAt(id) }] : rows, "answeredAt");
};
