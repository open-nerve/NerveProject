/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { expect, it } from "vitest";
import { EUserWorkspaceRoles } from "@nerve/types";
import { favoritesOn } from "./favorites-gate";

// Who reads and writes his favorites in a workspace (M7/P7 spec 2.2, R2): its admins and members, as nerve's
// favorite.read and favorite.write decide; its guests are refused (forbidden), and one with no role there (not its
// member, or its workspaces not yet fetched) has none.

const T = true,
  F = false;
const roles = [
  ["an admin", EUserWorkspaceRoles.ADMIN, T],
  ["a member", EUserWorkspaceRoles.MEMBER, T],
  ["a guest", EUserWorkspaceRoles.GUEST, F],
  ["one with no role", undefined, F],
] as const;

it.each(roles)("offers his favorites to %s (role %s): %s", (_who, role, on) => {
  expect(favoritesOn(role)).toBe(on);
});
