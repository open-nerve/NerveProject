/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */

/**
 * Whom a picker of several people lists, of a work item's assignees or a module's members: the project's members, then
 * whoever is picked and is not one of them (they left the project or are its guests now), to be taken off. nerve keeps
 * such a person on what they are on, and adds them to nothing.
 */
export function listedMembers(members: readonly string[], picked: readonly string[]): string[] {
  return [...members, ...picked.filter((id) => !members.includes(id))];
}
