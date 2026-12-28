/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router";
import { describe, expect, it, vi } from "vitest";
import type { Project, ProjectRole, WorkspaceRole } from "@nerve/api-client";
import { renderFormattedDate } from "@nerve/utils";
import { emptyShown, shown } from "@/lib/fake-controls";
import { callerInWeb, its, type Caller } from "@/store/user/fake-permissions";
import type { IUserPermissionStore } from "@/store/user/permissions.store";
import { ProjectCard } from "./card";

// What a project's card offers its caller (M3 design 3.4, 9.2). Archived, it offers restoring and deleting the project
// to those nerve lets do it (project.unarchive and project.delete: its admins, and its members who are the workspace's
// admins), in the card and in its menu. Not archived, it links its settings to its admins and members, who read them,
// and to whom nerve lets change them (project.update: its admins, and its members who are the workspace's admins, its
// guests among them); its other guests are told they joined it, and one who is no member of it is offered joining it.
// The card renders on the server, at the workspace's projects, with stand-ins for its menu, its buttons and its
// tooltips (fake-controls.ts, which keeps the items and props it was given, a tooltip's label shown beside what it is
// the tooltip of), for @nerve/i18n, whose text is its key, then the values it was given
// (fake-i18n-values.ts); the caller's permissions are the store's own, over acme and its project web as nerve lists
// them to him (fake-permissions.ts).

const caller = vi.hoisted(() => {
  const held: { permissions?: IUserPermissionStore } = {};
  return held;
});
vi.mock("@/hooks/use-profile-image", () => import("@/lib/fake-profile-image"));
vi.mock("@/components/assets/project-cover", () => ({ ProjectCover: () => null }));
vi.mock("@/hooks/store/user", () => ({ useUserPermissions: () => caller.permissions }));
vi.mock("@/hooks/store/use-member", () => ({ useMember: () => ({ getUserDetails: () => undefined }) }));
vi.mock("@/components/favorites/favorite-star", () => ({ FavoriteStar: () => null }));
vi.mock("@nerve/ui", () => import("@/lib/fake-controls"));
vi.mock("@nerve/propel/button", () => import("@/lib/fake-controls"));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n-values"));
vi.mock("@/lib/auth/api-client", () => import("@/lib/auth/fake-tab"));
// a tooltip shows its label beside what it is the tooltip of
vi.mock("@makeplane/propel/components/tooltip", () => import("@/lib/fake-controls"));

/**
 * Signs the caller in as nerve lists acme and web to him, his role in each (null: he sees web, no member of it), and
 * shows him web's card, archived or not: what it offers him, in the card and in its menu.
 */
async function offeredTo(workspaceRole: WorkspaceRole, projectRole: ProjectRole | null, archived: boolean) {
  const { permissions, acme, web } = await callerInWeb(workspaceRole, projectRole);
  caller.permissions = permissions;
  emptyShown();
  const project = { ...web, archived_at: archived ? "2026-10-02T09:00:00Z" : null };
  const card = renderToStaticMarkup(
    <MemoryRouter initialEntries={[`/${acme.slug}/projects`]}>
      <Routes>
        <Route path=":workspaceSlug/projects" element={<ProjectCard project={project} openDialog={() => {}} />} />
      </Routes>
    </MemoryRouter>
  );
  // the link to its settings (an icon alone), as the card renders it, if it does
  const settingsLink = new RegExp(`<a [^>]*href="/${acme.slug}/settings/projects/${web.id}"[^>]*>`).exec(card)?.[0];
  const inCard = {
    restore: />common\.actions\.restore</.test(card),
    delete: card.includes('aria-label="common.actions.delete"'),
    settings: settingsLink !== undefined,
    settingsName: settingsLink && /aria-label="([^"]*)"/.exec(settingsLink)?.[1],
    joined: />project_dialogs\.joined</.test(card),
    buttons: shown.buttons.map((button) => button.children),
  };
  // the items the menu shows, as ContextMenu picks them: every item but one whose shouldRender is false
  const items = shown.menus.flatMap((menu) => menu.items.filter((item) => item.shouldRender !== false));
  return { inCard, menu: items.map(({ key }) => key), names: items.map(({ title }) => title), project };
}

describe("a project's card", () => {
  it.each<Caller & { offered: boolean }>([
    { ...its.admin, offered: true },
    { ...its.memberAdmin, offered: true },
    { ...its.guestAdmin, offered: true },
    { ...its.member, offered: false },
    { ...its.guest, offered: false },
    { ...its.outsider, offered: false },
  ])("archived, offers $who restoring and deleting it when nerve lets him", async (row) => {
    const { inCard, menu } = await offeredTo(row.workspaceRole, row.projectRole, true);
    const offered = row.offered ? ["restore", "delete"] : [];
    expect([inCard.restore, inCard.delete, menu]).toEqual([row.offered, row.offered, offered]);
  });

  it("says, in the page's language, when it was made, having no description, and how many members it has", async () => {
    const { permissions, acme, web } = await callerInWeb(its.admin.workspaceRole, its.admin.projectRole);
    caller.permissions = permissions;
    const cardOf = (project: Project) =>
      renderToStaticMarkup(
        <MemoryRouter initialEntries={[`/${acme.slug}/projects`]}>
          <Routes>
            <Route path=":workspaceSlug/projects" element={<ProjectCard project={project} openDialog={() => {}} />} />
          </Routes>
        </MemoryRouter>
      );
    const alone = cardOf({ ...web, member_ids: [] });
    expect(alone).toContain(`common.created_on ${renderFormattedDate(web.created_at, "en")}`);
    expect(alone).toContain('<span data-tooltip="">project_dialogs.no_member_yet</span>');
    expect(cardOf({ ...web, member_ids: ["u-bob"] })).toContain(
      '<span data-tooltip="">project_dialogs.members_count 1</span>'
    );
  });

  it.each<Caller & { linked: boolean }>([
    { ...its.admin, linked: true },
    { ...its.memberAdmin, linked: true },
    { ...its.guestAdmin, linked: true },
    { ...its.member, linked: true },
    { ...its.guest, linked: false },
    { ...its.outsider, linked: false },
  ])(
    "not archived, links its settings to its members and whom nerve lets change them, not its guests: $who",
    async (row) => {
      const { inCard, menu } = await offeredTo(row.workspaceRole, row.projectRole, false);
      expect([inCard.settings, menu.includes("settings")]).toEqual([row.linked, row.linked]);
    }
  );

  it.each<Caller>([its.admin, its.member, its.guest, its.outsider])(
    "not archived, offers $who opening it in a new tab, which its menu keeps the browser's own from offering",
    async (row) => {
      const { menu } = await offeredTo(row.workspaceRole, row.projectRole, false);
      expect(menu).toContain("open-new-tab");
    }
  );

  it("names what its menu offers in the page's language, in one order: its settings or joining it, a new tab, its link; archived, restoring and deleting it", async () => {
    const names = async (caller: Caller, archived = false) =>
      (await offeredTo(caller.workspaceRole, caller.projectRole, archived)).names;
    const anyone = ["common.actions.open_in_new_tab", "common.actions.copy_link"];
    expect(await names(its.admin)).toEqual(["settings", ...anyone]);
    expect(await names(its.outsider)).toEqual(["common.join", ...anyone]);
    expect(await names(its.admin, true)).toEqual(["common.actions.restore", "common.actions.delete"]);
  });

  it("names its settings link by the project, tells a guest he joined it and offers one who is no member joining, in the page's language", async () => {
    const admin = await offeredTo(its.admin.workspaceRole, its.admin.projectRole, false);
    const guest = await offeredTo(its.guest.workspaceRole, its.guest.projectRole, false);
    const outsider = await offeredTo(its.outsider.workspaceRole, its.outsider.projectRole, false);
    expect([admin.inCard.settingsName, guest.inCard.joined, outsider.inCard.buttons]).toEqual([
      `project_dialogs.settings_link ${admin.project.name}`,
      true,
      ["common.join"],
    ]);
  });
});
