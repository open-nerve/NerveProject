// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ProjectRole } from "@nerve/api-client";
import { json, problem, refusedField } from "@/lib/auth/fake-nerve";
import { switchAccount } from "@/lib/auth/fake-tab";
import { all, dialog, names, pick, press, settle } from "@/lib/fake-dom";
import { toasts } from "@/lib/fake-toast";
import { pageTab, type PageTab } from "@/store/fake-page-tab";
import { loadWorkspaceMembers, membershipOf } from "@/store/member/workspace/fake-members";
import { loadProjectMembers, projectMemberOf } from "@/store/project/fake-projects";
import { AddProjectMembersModal } from "./add-project-members-modal";

// Whom the project's add-members modal offers, and what it does with nerve's answer (M3 design 2 P5, 3.5, 3.19, 7.1,
// 7.6): of acme's members, bob is web's already and sid's membership ended; ann, wes (its admin) and gus (its guest) are
// not web's. The modal, its lists and the stores are real, over a fake nerve.

const onClose = vi.fn();
let tab: PageTab;
const show = async (isOpen = true) => {
  await tab.show(
    <AddProjectMembersModal isOpen={isOpen} onClose={onClose} workspaceSlug="acme" projectId={tab.web.id} />
  );
  await settle(1_000);
};
beforeEach(async () => {
  vi.useFakeTimers();
  onClose.mockReset();
  tab = await pageTab();
  await loadWorkspaceMembers(tab.nerve, tab.app.memberRoot, tab.acme, [
    membershipOf("ann"),
    membershipOf("bob"),
    membershipOf("sid", { is_active: false }),
    membershipOf("wes", { role: 20 }),
    membershipOf("gus", { role: 5 }),
  ]);
  await loadProjectMembers(tab.nerve, tab.app.memberRoot, tab.web.id, [projectMemberOf(tab.web, "bob")]);
  tab.nerve.calls.length = 0;
  await show();
});

const NOBODY = "project_dialogs.select_member";
const ROLE: Record<ProjectRole, string> = {
  5: "role_details.guest.title",
  15: "role_details.member.title",
  20: "role_details.admin.title",
};
/** What the row's two selects show: whom it adds, and as what. */
const row = () => names("button", dialog()).slice(0, 2);
/** Picks, in the row, whom the option that starts with name is of. */
async function add(name: string) {
  await press(all("button", dialog())[0]);
  await pick(all("option").find((option) => option.textContent?.includes(`${name} (`)));
  await settle();
}
/** Picks the role in the row. */
async function as(role: ProjectRole) {
  await press(all("button", dialog())[1]);
  await pick(ROLE[role]);
  await settle();
}
const ADD = "add_member";
const adding = (name: string, role: ProjectRole) => [
  "POST",
  `/api/v0/projects/${tab.web.id}/members`,
  { members: [{ member_id: `u-${name}`, role }] },
];

describe("AddProjectMembersModal", () => {
  it("empties once it has gone, and never what is chosen in it once it is open again", async () => {
    await add("ann");
    await press("cancel");
    expect(onClose).toHaveBeenCalledOnce();
    await show(false);
    await show();
    await add("wes");
    await settle(1_000);
    expect(row()[0]).toContain("wes");
    await press("cancel");
    await show(false);
    await show();
    expect(row()[0]).toBe(NOBODY);
  });

  it("offers the workspace's active members who are not the project's", async () => {
    await press(NOBODY);
    expect(all("option").map((option) => option.textContent?.match(/([a-z]+) \(/)?.[1])).toEqual(["ann", "gus", "wes"]);
  });

  it("offers each the roles he may have, his own in the workspace first: its admin's, and its guest's, alone", async () => {
    for (const [name, role] of [
      ["wes", 20],
      ["gus", 5],
    ] as const) {
      // oxlint-disable-next-line no-await-in-loop -- one after the other
      await add(name);
      expect(row()[1]).toBe(ROLE[role]);
    }
  });

  it.each([5, 15, 20] as const)("adds ann with the number of the role picked, %s", async (role) => {
    await add("ann");
    await as(role);
    await press(ADD);
    expect(tab.sent()).toEqual([adding("ann", role)]);
  });

  it("adds them, then closes and says so, busy until then", async () => {
    await add("ann");
    await press(ADD);
    await press(`${ADD}...`);
    expect([tab.sent(), onClose.mock.calls]).toEqual([[adding("ann", 15)], []]);
    await tab.answer(json(201, { data: [projectMemberOf(tab.web, "ann")] }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(toasts).toEqual([{ type: "success", title: "toast.success", message: "project_dialogs.members_added" }]);
  });

  it("says under the row that nobody is picked, and sends nothing", async () => {
    await press(ADD);
    expect([dialog()?.textContent?.includes("project_dialogs.member_required"), tab.sent()]).toEqual([true, []]);
  });

  it("stays open, keeps the picks and shows nerve's reason when it refuses them", async () => {
    await add("ann");
    await press(ADD);
    await tab.answer(refusedField("members[0].member_id", "duplicate"));
    expect(onClose).not.toHaveBeenCalled();
    expect(toasts).toEqual([{ type: "error", title: "toast.error", message: "errors.validation_failed" }]);
    await press(ADD);
    expect(tab.sent()).toEqual([adding("ann", 15), adding("ann", 15)]);
  });

  it.each([
    { settles: "is made", response: () => json(201, { data: [projectMemberOf(tab.web, "ann")] }) },
    { settles: "is refused", response: () => problem(403, "forbidden") },
  ])("neither closes nor says anything when the adding $settles after another tab moved this one", async (late) => {
    await add("ann");
    await press(ADD);
    await act(async () => switchAccount());
    await tab.answer(late.response());
    expect([onClose.mock.calls, toasts]).toEqual([[], []]);
  });
});
