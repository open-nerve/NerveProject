/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { CounterEvidence } from "./paged-groups.evidence";
import type { Group, PagedGroups } from "./paged-groups";
import type { PagePart } from "./paged-groups.refs";

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

/** Empty containers are placeholders, never proof that an unrequested part was read. */
export function emptyGroup(): Mutable<Group> {
  return { total: 0, rows: Object.freeze([]), nextCursor: null, boundary: null, cursorBoundary: null, stale: false };
}

/**
 * A list's next value while it is made of the one before: what is written is copied as it is first written, and all the
 * rest is the same object in both, so that a change of a board of a thousand rows costs the groups it touches. The value
 * before stays as it was for whoever has it, a read's own answer among them, by which the changes are made again.
 */
export class GroupsDraft {
  private readonly next: Mutable<PagedGroups>;
  private readonly groups: Map<string, Group>;
  private readonly cells = new Map<string, Map<string, Group>>();
  /** The groups and cells that are the next value's alone, and may be written. */
  private readonly own = new Set<Group>();
  private totals: Map<string, number> | undefined;
  private evidence: Map<string, CounterEvidence> | undefined;
  constructor(from: PagedGroups) {
    this.groups = new Map(from.groups);
    this.next = { ...from, groups: this.groups };
  }
  /** What has been made so far; the list's own count and mark are written on it. */
  get value(): PagedGroups & Mutable<Pick<PagedGroups, "total" | "stale">> {
    return this.next;
  }
  /** The group, or the cell of its lanes, that part names, to write in: an empty one where the list has none. */
  group({ group, subgroup }: PagePart): Mutable<Group> {
    const outer = this.write(this.groups, group);
    if (subgroup === undefined) return outer;
    let cells = this.cells.get(group);
    if (!cells) {
      cells = new Map(outer.subgroups);
      this.cells.set(group, cells);
      outer.subgroups = cells;
    }
    return this.write(cells, subgroup);
  }
  /** The lanes' counts, to write in. */
  get subgroupTotals(): Map<string, number> {
    return (this.totals ??= this.next.subgroupTotals = new Map(this.next.subgroupTotals));
  }
  /** What each counter was counted by, to write in. */
  get counterEvidence(): Map<string, CounterEvidence> {
    return (this.evidence ??= this.next.counterEvidence = new Map(this.next.counterEvidence));
  }
  private write(groups: Map<string, Group>, key: string): Mutable<Group> {
    const held = groups.get(key);
    if (held && this.own.has(held)) return held;
    const group = held ? { ...held } : emptyGroup();
    this.own.add(group);
    groups.set(key, group);
    return group;
  }
}
