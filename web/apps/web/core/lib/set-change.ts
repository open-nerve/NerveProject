/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { SetChange } from "@nerve/types";

/** What a change makes of a set: its removals taken out, its additions not in it put after, the others in their order. */
export function setAfter(held: readonly string[], change: SetChange): string[] {
  const removed = new Set(change.remove);
  return [...new Set([...held.filter((id) => !removed.has(id)), ...(change.add ?? [])])];
}

/**
 * The change that makes the set after of the set before, setAfter's inverse. A dropdown gives the whole set as it is
 * with its pick, of the set it showed: what the user picked is the change between the two.
 */
export function setChange(before: readonly string[], after: readonly string[]): Required<SetChange> {
  return {
    add: after.filter((id) => !before.includes(id)),
    remove: before.filter((id) => !after.includes(id)),
  };
}
