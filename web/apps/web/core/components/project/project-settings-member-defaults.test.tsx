// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Project } from "@nerve/api-client";
import { json, problem, refusedField } from "@/lib/auth/fake-nerve";
import { switchAccount } from "@/lib/auth/fake-tab";
import { all, pick, press } from "@/lib/fake-dom";
import { toasts } from "@/lib/fake-toast";
import { pageTab, type PageTab } from "@/store/fake-page-tab";
import { loadWorkspaceMembers, membershipOf } from "@/store/member/workspace/fake-members";
import { loadProjectMembers, projectMemberOf } from "@/store/project/fake-projects";
import { its, type Caller } from "@/store/user/fake-permissions";
import { ProjectSettingsMemberDefaults } from "./project-settings-member-defaults";

// What the project's member defaults send (v0 design 7.7: a change whose body depends on what the store holds is built
// in its turn), what the page says of them (M3 design 7.1), and whom it lets change them (3.4). The page, its lists and
// the stores are real, over a fake nerve; web's lead is bob and its default assignee cat, both its members, as ann is.

let tab: PageTab;
async function opened(caller: Pick<Caller, "workspaceRole" | "projectRole"> = its.admin) {
  tab = await pageTab(caller, { project_lead_id: "u-bob", default_assignee_id: "u-cat" });
  const { nerve, app, acme, web, show } = tab;
  await loadWorkspaceMembers(
    nerve,
    app.memberRoot,
    acme,
    ["ann", "bob", "cat"].map((name) => membershipOf(name))
  );
  await loadProjectMembers(
    nerve,
    app.memberRoot,
    web.id,
    ["ann", "bob", "cat"].map((name) => projectMemberOf(web, name))
  );
  nerve.calls.length = 0;
  await show(<ProjectSettingsMemberDefaults workspaceSlug="acme" projectId={web.id} />);
}
beforeEach(async () => {
  vi.useFakeTimers();
  await opened();
});

const lead = () => all("button")[0]!;
const assignee = () => all("button")[1]!;
const guests = () => document.querySelector<HTMLElement>('[role="switch"]')!;
/** Picks, in a select, the option of name. */
async function choose(select: HTMLElement, name: string) {
  await press(select);
  await pick(all("option").find((option) => option.textContent?.endsWith(name)));
}
const path = () => `/api/v0/projects/${tab.web.id}`;
const made = (fields: Partial<Project>) => json(200, { ...tab.web, ...fields });

describe("the project's member defaults", () => {
  it("changes the lead, then the default assignee, each alone: nerve keeps the other as it has it", async () => {
    await choose(lead(), "ann");
    // the lead's change is still out: nerve has not answered it
    await choose(assignee(), "none");
    await tab.answer(made({ project_lead_id: "u-ann" }));
    expect(tab.sent()).toEqual([
      ["PATCH", path(), { project_lead_id: "u-ann" }],
      ["PATCH", path(), { default_assignee_id: null }],
    ]);
    await tab.answer(made({ project_lead_id: "u-ann", default_assignee_id: null }));
    expect([lead().textContent, assignee().textContent]).toEqual(["Aann", "none"]);
  });

  it("turns the guests' view from nerve's last answer, not the switch's value: turned twice, it ends as it was", async () => {
    await press(guests());
    await press(guests());
    await tab.answer(made({ guest_view_all_features: true }));
    expect(tab.sent()).toEqual([
      ["PATCH", path(), { guest_view_all_features: true }],
      ["PATCH", path(), { guest_view_all_features: false }],
    ]);
  });

  it("says a change is made, and nerve's reason for refusing one", async () => {
    await choose(lead(), "ann");
    await tab.answer(made({ project_lead_id: "u-ann" }));
    await choose(lead(), "cat");
    await tab.answer(refusedField("project_lead_id", "not_allowed"));
    expect(toasts).toEqual([
      { type: "success", title: "success!", message: "project_settings.general.toast.success" },
      { type: "error", title: "toast.error", message: "errors.validation_failed" },
    ]);
    expect(lead().textContent).toBe("Aann");
  });

  describe.each([
    { change: "the lead's change", send: () => choose(lead(), "ann") },
    { change: "the default assignee's change", send: () => choose(assignee(), "ann") },
    { change: "the guests' view's change", send: () => press(guests()) },
  ])("$change", ({ send }) => {
    it.each([
      { settles: "is made", response: () => made({}) },
      { settles: "is refused", response: () => problem(403, "forbidden") },
    ])("says nothing when it $settles after another tab moved this one", async ({ response }) => {
      await send();
      await act(async () => switchAccount());
      await tab.answer(response());
      expect(toasts).toEqual([]);
    });
  });

  // whom nerve lets change the project (project.update: its admins, and its members who are the workspace's admins)
  it.each<Caller & { changes: boolean }>([
    { ...its.admin, changes: true },
    { ...its.memberAdmin, changes: true },
    { ...its.member, changes: false },
    { ...its.guest, changes: false },
    { ...its.outsider, changes: false },
  ])("lets $who change them when nerve does", async ({ changes, ...caller }) => {
    await opened(caller);
    const offered = [];
    for (const select of [lead(), assignee()]) {
      // oxlint-disable-next-line no-await-in-loop -- one after the other
      await press(select);
      offered.push(all("option").length > 0);
    }
    await press(guests());
    expect([...offered, tab.sent().length]).toEqual([changes, changes, changes ? 1 : 0]);
  });
});
