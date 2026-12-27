/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { expect, it } from "vitest";
import { allows, isOpenTo, levelOf, type Role } from "./permissions";

// What a page asks of nerve's rules by an action's name; that the names and their roles are nerve's own is a table of
// nerve's to say. Here: a rule of each kind, and who created what is acted on.

const ROLES: (Role | undefined)[] = [20, 15, 5, undefined];

it.each([
  ["project.update", [true, false, false, false], "project"],
  ["issue.update", [true, true, false, false], "project"],
  ["view.read", [true, true, true, false], "project"],
  ["project.create", [true, true, false, false], "workspace"],
] as const)("allows %s to an admin, a member, a guest and no one: %j", (action, allowed, level) => {
  expect(ROLES.map((role) => allows(action, role))).toEqual(allowed);
  expect(levelOf(action)).toBe(level);
});

it("allows who created it, a member, to delete a work item, and no guest; what has no such rule changes nothing", () => {
  expect(ROLES.map((role) => allows("issue.delete", role))).toEqual([true, false, false, false]);
  expect(ROLES.map((role) => allows("issue.delete", role, true))).toEqual([true, true, false, false]);
  expect(ROLES.map((role) => allows("project.update", role, true))).toEqual([true, false, false, false]);
});

it("opens a page to the roles it lists, and to no one without a role", () => {
  expect(ROLES.map((role) => isOpenTo({ access: [20, 15] }, role))).toEqual([true, true, false, false]);
});
