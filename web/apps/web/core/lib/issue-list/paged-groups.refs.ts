/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */

/** A group of a list, or a cell of a board's lanes: what has rows of its own, and is read by itself. */
export type PagePart = { group: string; subgroup?: string };
/** What nerve counts of a list: all of it, a group, a board's lane across its columns, or a cell of both. */
export type CounterRef =
  | { kind: "outer" }
  | { kind: "group"; group: string }
  | { kind: "cell"; group: string; subgroup: string }
  | { kind: "subgroup"; subgroup: string };

/** The group and the lane that a counter keeps to; of none where it counts them all. */
export function counterPlace(ref: CounterRef): Partial<PagePart> {
  switch (ref.kind) {
    case "outer":
      return {};
    case "group":
      return { group: ref.group };
    case "subgroup":
      return { subgroup: ref.subgroup };
    case "cell":
      return { group: ref.group, subgroup: ref.subgroup };
  }
}

/** Stable identity for a group or cell; cannot collide on delimiter characters. */
export function pagePartKey(part: PagePart): string {
  return JSON.stringify([part.group, part.subgroup]);
}
/** Stable identity for a counter, as pagePartKey's for a part. */
export function counterKey(ref: CounterRef): string {
  const { group, subgroup } = counterPlace(ref);
  return JSON.stringify([ref.kind, group, subgroup]);
}
/** The counter of the part alone. */
export function partCounter(part: PagePart): CounterRef {
  return part.subgroup === undefined
    ? { kind: "group", group: part.group }
    : { kind: "cell", group: part.group, subgroup: part.subgroup };
}
/**
 * Whether a read of the part, or of the whole list (null), gives all that the counter counts: that of one part has the
 * counts of the list, and of a cell's column and lane, beside its own, and nothing of what else they have.
 */
export function readsAll(part: PagePart | null, ref: CounterRef): boolean {
  return part === null || counterKey(partCounter(part)) === counterKey(ref);
}
/** Whether the counter counts what the part holds. */
export function countsPart(ref: CounterRef, part: PagePart): boolean {
  const { group, subgroup } = counterPlace(ref);
  return (group === undefined || group === part.group) && (subgroup === undefined || subgroup === part.subgroup);
}
