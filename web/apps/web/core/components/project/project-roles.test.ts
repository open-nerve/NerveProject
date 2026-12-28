/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, it } from "vitest";
import type { ProjectRole, WorkspaceRole } from "@nerve/api-client";
import { addableRoles, canRemove, roleChoices, type MembershipCaller, type ShownMembership } from "./project-roles";

// Which roles and removals the members page offers whom, and which roles a member is added with (M3 design 3.5). What
// the pages offer by them, and send, is member-list.test.tsx's and add-project-members-modal.test.tsx's.

/** A membership the page shows: its role, its member's role in the workspace, the caller's own or not. */
const shownAs = (role: ProjectRole, workspaceRole: WorkspaceRole, own = false): ShownMembership => ({
  own,
  role,
  workspaceRole,
});
const projectAdmin: MembershipCaller = { workspaceRole: 15, projectRole: 20 };
const workspaceAdmin: MembershipCaller = { workspaceRole: 20, projectRole: 20 };

describe("the roles a member is added with", () => {
  it.each<{ who: string; workspaceRole: WorkspaceRole | undefined; offered: ProjectRole[] }>([
    { who: "the workspace's admin: an admin's", workspaceRole: 20, offered: [20] },
    { who: "its member: any", workspaceRole: 15, offered: [5, 15, 20] },
    { who: "its guest: a guest's", workspaceRole: 5, offered: [5] },
    { who: "no one picked yet: any", workspaceRole: undefined, offered: [5, 15, 20] },
  ])("$who", ({ workspaceRole, offered }) => {
    expect(addableRoles(workspaceRole)).toEqual(offered);
  });
});

describe("what the members page offers", () => {
  it.each<{
    who: string;
    caller: MembershipCaller;
    membership: ShownMembership;
    choices: ProjectRole[];
    removable: boolean;
  }>([
    {
      who: "a project admin, for a member: the roles below his own, and the removal",
      caller: projectAdmin,
      membership: shownAs(15, 15),
      choices: [5, 15],
      removable: true,
    },
    {
      who: "a project admin, for another admin: no role, the removal",
      caller: projectAdmin,
      membership: shownAs(20, 15),
      choices: [],
      removable: true,
    },
    {
      who: "a project admin, for himself: neither",
      caller: projectAdmin,
      membership: shownAs(20, 15, true),
      choices: [],
      removable: false,
    },
    {
      who: "a project admin, for a guest of the workspace: a guest's role, and the removal",
      caller: projectAdmin,
      membership: shownAs(5, 5),
      choices: [5],
      removable: true,
    },
    {
      who: "a project admin, for a guest of the project who is the workspace's member: the roles below his own, and the removal",
      caller: projectAdmin,
      membership: shownAs(5, 15),
      choices: [5, 15],
      removable: true,
    },
    {
      who: "the workspace's admin, for another admin: every role, and the removal",
      caller: workspaceAdmin,
      membership: shownAs(20, 15),
      choices: [5, 15, 20],
      removable: true,
    },
    {
      who: "the workspace's admin, for a guest of the workspace: a guest's role alone, and the removal",
      caller: workspaceAdmin,
      membership: shownAs(5, 5),
      choices: [5],
      removable: true,
    },
    {
      who: "the workspace's admin, for himself: every role, no removal",
      caller: workspaceAdmin,
      membership: shownAs(20, 20, true),
      choices: [5, 15, 20],
      removable: false,
    },
    {
      who: "the workspace's admin who is the project's member, for its admin: every role, no removal",
      caller: { workspaceRole: 20, projectRole: 15 },
      membership: shownAs(20, 15),
      choices: [5, 15, 20],
      removable: false,
    },
    {
      who: "a project member, for a guest: neither",
      caller: { workspaceRole: 15, projectRole: 15 },
      membership: shownAs(5, 15),
      choices: [],
      removable: false,
    },
    {
      who: "the workspace's admin who is not the project's member: neither",
      caller: { workspaceRole: 20, projectRole: null },
      membership: shownAs(15, 15),
      choices: [],
      removable: false,
    },
  ])("$who", ({ caller, membership, choices, removable }) => {
    expect([roleChoices(caller, membership), canRemove(caller, membership)]).toEqual([choices, removable]);
  });
});
