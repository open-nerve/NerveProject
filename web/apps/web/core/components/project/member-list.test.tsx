// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ProjectRole } from "@nerve/api-client";
import { noContent, problem } from "@/lib/auth/fake-nerve";
import { switchAccount } from "@/lib/auth/fake-tab";
import { all, dialog, escape, find, get, names, pick, press } from "@/lib/fake-dom";
import { toasts } from "@/lib/fake-toast";
import { pageTab, type PageTab } from "@/store/fake-page-tab";
import { accountOf } from "@/store/member/fake-users";
import { loadWorkspaceMembers, membershipOf } from "@/store/member/workspace/fake-members";
import { loadProjectMembers, projectMemberOf } from "@/store/project/fake-projects";
import { seedAccount } from "@/store/user/fake-account";
import { its, type Caller } from "@/store/user/fake-permissions";
import { ProjectMemberList } from "./member-list";

// The members page of web, as each caller has it (M3 design 3.5, 7.1, 7.6, 9.2): whom it offers "Add member", those nerve
// lets add members (project_member.add: its admins, and its members who are the workspace's admins); what each row
// offers, by the rules of project-roles.ts; and what a role picked, a removal and the caller's leaving send and do. The
// page, its rows, their menus and dialogs, and the stores are real, over a fake nerve. The caller is me; gus is a guest
// of acme and of web, max web's admin, bob its member.

let tab: PageTab;
/** Opens web's members page for me, of these roles in acme and in web (null: he sees web, no member of it). */
async function opened({ workspaceRole, projectRole }: Pick<Caller, "workspaceRole" | "projectRole">) {
  tab = await pageTab({ workspaceRole, projectRole });
  const { nerve, app, acme, web } = tab;
  await seedAccount(nerve, app.user, accountOf("me"));
  await loadWorkspaceMembers(nerve, app.memberRoot, acme, [
    membershipOf("me", { role: workspaceRole }),
    membershipOf("gus", { role: 5 }),
    membershipOf("max"),
    membershipOf("bob"),
  ]);
  await loadProjectMembers(nerve, app.memberRoot, web.id, [
    ...(projectRole === null ? [] : [projectMemberOf(web, "me", projectRole)]),
    projectMemberOf(web, "gus", 5),
    projectMemberOf(web, "max", 20),
    projectMemberOf(web, "bob", 15),
  ]);
  nerve.calls.length = 0;
  await tab.show(<ProjectMemberList projectId={web.id} workspaceSlug={acme.slug} />);
}
beforeEach(() => {
  vi.useFakeTimers();
});

const rowOf = (name: string) =>
  [...document.querySelectorAll<HTMLTableRowElement>("tbody tr")].find((row) =>
    row.querySelector(`a[href="/acme/profile/u-${name}"]`)
  )!;
const ROLE: Record<ProjectRole, string> = {
  5: "role_details.guest.title",
  15: "role_details.member.title",
  20: "role_details.admin.title",
};
const roleButton = (name: string) =>
  all("button", rowOf(name)).find((button) => Object.values(ROLE).includes(button.textContent ?? ""));
const MENU = "common.item_options";
/** What the row of name offers: the roles its select has, and what its menu does. */
async function offered(name: string) {
  const select = roleButton(name);
  if (select) await press(select);
  const roles = names("option");
  if (select) await escape();
  const menu = find("button", MENU, rowOf(name));
  if (menu) await press(menu);
  const does = names("menuitem");
  if (menu) await escape();
  return { roles, does };
}
const roles = (...given: ProjectRole[]) => given.map((role) => ROLE[role]);

describe("the project's members page", () => {
  it.each<Caller & { adds: boolean }>([
    { ...its.admin, adds: true },
    { ...its.member, adds: false },
    { ...its.guest, adds: false },
    { ...its.memberAdmin, adds: true },
    { ...its.outsider, adds: false },
  ])('shows $who "Add member" when nerve lets him add members', async ({ adds, ...caller }) => {
    await opened(caller);
    expect(!!find("button", "add_member")).toBe(adds);
  });

  it("offers a project admin, for a guest of the workspace a guest's role alone, for himself his leaving", async () => {
    await opened(its.admin);
    expect(await offered("gus")).toEqual({ roles: roles(5), does: ["remove"] });
    expect(await offered("me")).toEqual({ roles: [], does: ["leave"] });
    expect(roleButton("me"), "his role is said alone").toBeUndefined();
    expect(rowOf("me").textContent).toContain(ROLE[20]);
  });

  it("says to a member each one's role alone: he changes none", async () => {
    await opened(its.member);
    for (const [name, role] of [
      ["gus", 5],
      ["me", 15],
      ["max", 20],
    ] as const) {
      expect(roleButton(name)).toBeUndefined();
      expect(rowOf(name).textContent).toContain(ROLE[role]);
    }
  });

  it("offers the workspace's admin who is the project's member, for its admin, every role and no removal", async () => {
    await opened(its.memberAdmin);
    expect(await offered("max")).toEqual({ roles: roles(5, 15, 20), does: [] });
  });

  it.each([5, 15, 20] as const)("makes bob of the role picked by its number, %s", async (role) => {
    await opened({ workspaceRole: 20, projectRole: 20 });
    await press(roleButton("bob"));
    await pick(ROLE[role]);
    expect(tab.sent()).toEqual([["PATCH", `/api/v0/project-members/${projectMemberOf(tab.web, "bob").id}`, { role }]]);
  });
});

const asked = [
  {
    request: "a removal",
    of: "bob",
    does: "remove",
    sends: () => ["DELETE", `/api/v0/project-members/${projectMemberOf(tab.web, "bob").id}`],
    /** Where the page is once it is made. */
    ends: () => `/acme/${tab.web.id}`,
  },
  {
    request: "the caller's leaving",
    of: "me",
    does: "leave",
    sends: () => ["POST", `/api/v0/projects/${tab.web.id}/leave`],
    ends: () => "/acme/projects",
  },
];
describe.each(asked)("the dialog that asks for $request", ({ of, does, sends, ends }) => {
  const WORDS = "project_dialogs.remove_member";
  beforeEach(async () => {
    await opened(its.admin);
    await press(get("button", MENU, rowOf(of)));
    await press(get("menuitem", does));
    expect(dialog()?.textContent).toContain(`${WORDS}.${does}_title`);
    expect(dialog()?.textContent).toContain(`${WORDS}.${does}_body`);
    expect(names("button", dialog())).toEqual(["cancel", does]);
    await press(does, dialog());
  });

  it("closes once nerve has made it", async () => {
    expect(tab.sent()).toEqual([[...sends(), undefined]]);
    expect(dialog()).not.toBeNull();
    await tab.answer(noContent());
    expect([dialog(), toasts, tab.address()]).toEqual([null, [], ends()]);
  });

  it("stays when nerve refuses it, the reason in a toast", async () => {
    await tab.answer(problem(403, "forbidden"));
    expect(names("button", dialog())).toEqual(["cancel", does]);
    expect(toasts).toEqual([{ type: "error", title: "toast.error", message: "errors.forbidden" }]);
  });

  it.each([
    { settles: "is made", response: noContent },
    { settles: "is refused", response: () => problem(403, "forbidden") },
  ])("neither closes nor says anything when it $settles after another tab moved this one", async (row) => {
    await act(async () => switchAccount());
    await tab.answer(row.response());
    expect([toasts, tab.address()]).toEqual([[], `/acme/${tab.web.id}`]);
    // but the project he has left takes its page with it
    expect(dialog() === null).toBe(does === "leave" && row.settles === "is made");
  });
});
