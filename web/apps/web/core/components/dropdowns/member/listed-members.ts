/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useState } from "react";

/**
 * The former members a picker of several people (a work item's assignees, a module's members) lists beside the
 * project's members: whoever is picked and is not one of them, having left the project or being its guest now; no one
 * while the members are not read. nerve keeps such a person on what they are on and adds them to nothing: they can be
 * taken off, and not put back. One taken off keeps their place until the list closes, not to be pressed: were the next
 * to move up there, a double click would take that one off as well.
 */
export function useFormerMembers(
  members: readonly string[] | null | undefined,
  picked: readonly string[],
  isOpen: boolean
) {
  const [kept, setKept] = useState<readonly string[]>([]);
  const former = members ? [...new Set([...kept, ...picked])].filter((id) => !members.includes(id)) : [];
  const keep = isOpen ? former : [];
  if (keep.join() !== kept.join()) setKept(keep);
  return { former, takenOff: former.filter((id) => !picked.includes(id)) };
}
