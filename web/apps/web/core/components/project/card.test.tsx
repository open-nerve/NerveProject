// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Project } from "@nerve/api-client";
import { renderFormattedDate } from "@nerve/utils";
import { all, find, host, names, rest } from "@/lib/fake-dom";
import { loadFavorites } from "@/store/favorites/fake-favorites";
import { pageTab } from "@/store/fake-page-tab";
import { its, type Caller } from "@/store/user/fake-permissions";
import { ProjectCard } from "./card";

vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n-values"));

// What a project's card offers its caller (M3 design 3.4, 9.2). Archived, it offers restoring and deleting the project
// to those nerve lets do it (project.unarchive and project.delete: its admins, and its members who are the workspace's
// admins), in the card and in its menu. Not archived, it links its settings to its admins and members, who read them,
// and to whom nerve lets change them (project.update: its admins, and its members who are the workspace's admins, its
// guests among them); its other guests are told they joined it, and one who is no member of it is offered joining it.
// Its star (M7/P7 spec 2.5, R9) it offers the workspace's admins and members, whatever their role in the project, once
// their favorites there are held, on a project they are members of that is not archived. The card, its menu, its
// tooltips and the stores are real.

beforeEach(() => {
  vi.useFakeTimers();
});

const ARCHIVED = { archived_at: "2026-10-02T09:00:00Z" };
/** Shows the caller web's card, as fields say, his favorites in acme held (an empty list) or not read yet. */
async function shownTo(caller: Caller, fields: Partial<Project> = {}, { held = true } = {}) {
  const tab = await pageTab(caller, fields);
  if (held) await loadFavorites(tab.nerve, tab.app.favorites, [], tab.acme);
  await tab.show(<ProjectCard project={tab.web} openDialog={() => {}} />);
  return tab;
}
/** What the card's own menu offers, opened as the pointer's other button does. */
async function menu() {
  await act(async () => host.querySelector("article")!.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true })));
  return names("menuitem");
}
const settings = () => host.querySelector('a[href^="/acme/settings/projects/"]');
const star = () => all("button", host).find((button) => button.hasAttribute("aria-pressed"));

describe("a project's card", () => {
  it.each<Caller & { offered: boolean }>([
    { ...its.admin, offered: true },
    { ...its.memberAdmin, offered: true },
    { ...its.guestAdmin, offered: true },
    { ...its.member, offered: false },
    { ...its.guest, offered: false },
    { ...its.outsider, offered: false },
  ])("archived, offers $who restoring and deleting it when nerve lets him", async ({ offered, ...caller }) => {
    await shownTo(caller, ARCHIVED);
    const both = offered ? ["common.actions.restore", "common.actions.delete"] : [];
    expect(names("button", host)).toEqual(both);
    expect(await menu()).toEqual(both);
  });

  it.each([
    { members: [], says: "project_dialogs.no_member_yet" },
    { members: ["u-bob"], says: "project_dialogs.members_count 1" },
  ])("says when it was made, having no description, and how many members it has: $says", async ({ members, says }) => {
    const { web } = await shownTo(its.admin, { member_ids: members });
    expect(host.textContent).toContain(`common.created_on ${renderFormattedDate(web.created_at, "en")}`);
    const shownMembers = members.length
      ? host.querySelector<HTMLElement>("div.cursor-pointer")
      : [...host.querySelectorAll("span")].find((span) => span.textContent === says);
    await rest(shownMembers);
    expect(document.querySelector('[role="tooltip"]')?.textContent).toBe(says);
  });

  it.each<Caller & { linked: boolean }>([
    { ...its.admin, linked: true },
    { ...its.memberAdmin, linked: true },
    { ...its.guestAdmin, linked: true },
    { ...its.member, linked: true },
    { ...its.guest, linked: false },
    { ...its.outsider, linked: false },
  ])(
    "not archived, links its settings, by its name, to its members and whom nerve lets change them, not its guests: $who",
    async ({ linked, ...caller }) => {
      const { web } = await shownTo(caller);
      expect(settings()?.getAttribute("aria-label")).toBe(
        linked ? `project_dialogs.settings_link ${web.name}` : undefined
      );
    }
  );

  it.each<Caller & { first: string[] }>([
    { ...its.admin, first: ["settings"] },
    { ...its.member, first: ["settings"] },
    { ...its.guest, first: [] },
    { ...its.outsider, first: ["common.join"] },
  ])(
    "offers $who in its menu, in one order, its settings or joining it, a new tab (the browser's own menu is not there) and its link",
    async ({ first, ...caller }) => {
      await shownTo(caller);
      expect(await menu()).toEqual([...first, "common.actions.open_in_new_tab", "common.actions.copy_link"]);
    }
  );

  it("tells a guest he joined it, and offers one who is no member joining", async () => {
    await shownTo(its.guest);
    expect([host.textContent?.includes("project_dialogs.joined"), find("button", "common.join")]).toEqual([
      true,
      undefined,
    ]);
    await shownTo(its.outsider);
    expect([host.textContent?.includes("project_dialogs.joined"), !!find("button", "common.join")]).toEqual([
      false,
      true,
    ]);
  });

  it.each<Caller & { starred: boolean }>([
    { ...its.admin, starred: true },
    { ...its.member, starred: true },
    { ...its.memberAdmin, starred: true },
    { ...its.guestAdmin, starred: true },
    { who: "its guest who is the workspace's member", workspaceRole: 15, projectRole: 5, starred: true },
    { ...its.guest, starred: false },
    { ...its.outsider, starred: false },
  ])(
    "offers $who its star, after its link's copy, when he is its member and the workspace's admin or member",
    async ({ starred, ...caller }) => {
      const { web } = await shownTo(caller);
      expect(names("button", host).slice(0, 2)).toEqual(
        starred
          ? ["common.actions.copy_link", `favorite_star.add ${web.name}`]
          : ["common.actions.copy_link", ...(caller.projectRole === null ? ["common.join"] : [])]
      );
      expect(star()?.getAttribute("aria-pressed")).toBe(starred ? "false" : undefined);
    }
  );

  it("offers no star of an archived project, nor before the caller's favorites in the workspace are held", async () => {
    await shownTo(its.admin, ARCHIVED);
    expect(star()).toBeUndefined();
    await shownTo(its.admin, {}, { held: false });
    expect(star()).toBeUndefined();
  });
});
