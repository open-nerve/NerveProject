/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// Types and utilities for member filtering
import type { TMemberOrderByOptions } from "@nerve/constants";
import type { MemberUser, ProjectMember, WorkspaceMember } from "@nerve/api-client";

export interface IMemberFilters {
  order_by?: TMemberOrderByOptions;
  roles?: string[];
}

/** What a list of members is ordered by: ascending, or descending with a minus before it. */
type MemberField = Exclude<TMemberOrderByOptions, `-${string}`>;
type Membership = Pick<ProjectMember, "role" | "created_at">;

/** The field of a member as text whose order is the field's: he joined when his membership began. */
function sortKey(field: MemberField, user: MemberUser, membership: Membership): string {
  switch (field) {
    case "display_name":
      return user.display_name.toLowerCase();
    case "full_name":
      return `${user.first_name} ${user.last_name}`.toLowerCase().trim();
    case "email":
      return user.email?.toLowerCase() ?? "";
    case "joining_date":
      return new Date(membership.created_at).toISOString();
    case "role":
      return String(membership.role).padStart(2, "0");
  }
}

/** The members in the order asked for, or as they are for none; one the store has no profile of keeps his place. */
function sortMembers<T extends Membership>(
  members: T[],
  users: Record<string, MemberUser>,
  userIdOf: (member: T) => string,
  orderBy: TMemberOrderByOptions | undefined
): T[] {
  if (!orderBy) return members;
  const descending = orderBy.startsWith("-");
  const field = (descending ? orderBy.slice(1) : orderBy) as MemberField;
  return members.toSorted((a, b) => {
    const [aUser, bUser] = [users[userIdOf(a)], users[userIdOf(b)]];
    if (!aUser || !bUser) return 0;
    const comparison = sortKey(field, aUser, a).localeCompare(sortKey(field, bUser, b));
    return descending ? -comparison : comparison;
  });
}

/** A project's members of the roles asked for, or all of them for none, in the order asked for. */
export function filteredProjectMembers(
  members: ProjectMember[],
  users: Record<string, MemberUser>,
  { roles, order_by }: IMemberFilters = {}
): ProjectMember[] {
  const shown = roles?.length ? members.filter((member) => roles.includes(String(member.role))) : members;
  return sortMembers(shown, users, (member) => member.member_id, order_by);
}

/** What a member of a workspace is filtered by: "suspended", whatever his role, once his membership has ended. */
const workspaceRoleOf = (member: WorkspaceMember) => (member.is_active ? String(member.role) : "suspended");

/** As filteredProjectMembers, of a workspace (workspaceRoleOf). */
export function filteredWorkspaceMembers(
  members: WorkspaceMember[],
  users: Record<string, MemberUser>,
  { roles, order_by }: IMemberFilters = {}
): WorkspaceMember[] {
  const shown = roles?.length ? members.filter((member) => roles.includes(workspaceRoleOf(member))) : members;
  return sortMembers(shown, users, (member) => member.member.id, order_by);
}
