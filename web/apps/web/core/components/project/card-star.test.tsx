/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProjectRole, Workspace, WorkspaceRole } from "@nerve/api-client";
import { emptyShown } from "@/lib/fake-controls";
import { favoritesTab, loadFavorites } from "@/store/favorites/fake-favorites";
import type { IFavoriteStore } from "@/store/favorites/favorite.store";
import { callerInWeb, its, type Caller } from "@/store/user/fake-permissions";
import type { IUserPermissionStore } from "@/store/user/permissions.store";
import { ProjectCard } from "./card";

// A project's card offers its star (M7/P7 spec 2.5, R9) to the workspace's admins and members once their favorites
// there are held, on a project they are members of that is not archived: nerve refuses the favorite of a project one
// is no member of (422), and offers none of an archived one. The project's role does not decide it: its guest who is
// the workspace's member has one. The star sits beside the card's link's copy, its title leaving room for both. The
// card renders on the server, at the workspace's projects, with the stand-ins of card.test.tsx; the caller's
// permissions are the store's own (fake-permissions.ts), his favorites a real store over a fake nerve, and the star
// the real one.

const caller = vi.hoisted(() => {
  const held: { permissions?: IUserPermissionStore; workspace?: Workspace; favorites?: IFavoriteStore } = {};
  return held;
});
vi.mock("@/hooks/use-profile-image", () => import("@/lib/fake-profile-image"));
vi.mock("@/components/assets/project-cover", () => ({ ProjectCover: () => null }));
vi.mock("@/hooks/store/user", () => ({ useUserPermissions: () => caller.permissions }));
vi.mock("@/hooks/store/use-workspace", () => ({
  useWorkspace: () => ({
    getWorkspaceBySlug: (slug: string) => (slug === caller.workspace?.slug ? caller.workspace : null),
  }),
}));
vi.mock("@/hooks/store/use-favorites", () => ({ useFavorites: () => caller.favorites }));
vi.mock("@/hooks/store/use-member", () => ({ useMember: () => ({ getUserDetails: () => undefined }) }));
vi.mock("./delete-project-modal", () => ({ DeleteProjectModal: () => null }));
vi.mock("./join-project-modal", () => ({ JoinProjectModal: () => null }));
vi.mock("./archive-restore-modal", () => ({ ArchiveRestoreProjectModal: () => null }));
vi.mock("@nerve/ui", () => import("@/lib/fake-controls"));
vi.mock("@nerve/propel/button", () => import("@/lib/fake-controls"));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n-values"));
vi.mock("@/lib/auth/api-client", () => import("@/lib/auth/fake-tab"));
vi.mock("@makeplane/propel/components/tooltip", () => import("@/lib/fake-controls"));

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

/**
 * web's card as acme's projects page shows it to the caller of workspaceRole in acme and projectRole in web (null: no
 * member of it), archived or not, his favorites in acme held (an empty list) or not read yet.
 */
async function cardOf(
  workspaceRole: WorkspaceRole,
  projectRole: ProjectRole | null,
  { archived = false, held = true } = {}
) {
  const { permissions, acme, web } = await callerInWeb(workspaceRole, projectRole);
  const { nerve, store } = favoritesTab();
  if (held) await loadFavorites(nerve, store, []);
  Object.assign(caller, { permissions, workspace: acme, favorites: store });
  emptyShown();
  const project = { ...web, archived_at: archived ? "2026-10-02T09:00:00Z" : null };
  const card = renderToStaticMarkup(
    <MemoryRouter initialEntries={[`/${acme.slug}/projects`]}>
      <Routes>
        <Route path=":workspaceSlug/projects" element={<ProjectCard project={project} />} />
      </Routes>
    </MemoryRouter>
  );
  return { card, name: web.name };
}

/** The card's star, as it renders: its name and whether it is pressed; undefined for none. */
const starOf = (card: string) => {
  const button = /<button [^>]*aria-pressed="[^"]*"[^>]*>/.exec(card)?.[0];
  return button && [/aria-label="([^"]*)"/.exec(button)?.[1], /aria-pressed="([^"]*)"/.exec(button)?.[1]];
};

describe("a project's card", () => {
  it.each<Caller & { starred: boolean }>([
    { ...its.admin, starred: true },
    { ...its.member, starred: true },
    { ...its.memberAdmin, starred: true },
    { ...its.guestAdmin, starred: true },
    { who: "its guest who is the workspace's member", workspaceRole: 15, projectRole: 5, starred: true },
    { ...its.guest, starred: false },
    { ...its.outsider, starred: false },
  ])(
    "not archived, offers $who its star when he is a member of it and the workspace's admin or member",
    async (row) => {
      const { card, name } = await cardOf(row.workspaceRole, row.projectRole);
      expect(starOf(card)).toEqual(row.starred ? [`favorite_star.add ${name}`, "false"] : undefined);
    }
  );

  it("offers no star of an archived project, even to its admin", async () => {
    const { card } = await cardOf(its.admin.workspaceRole, its.admin.projectRole, { archived: true });
    expect(starOf(card)).toBeUndefined();
  });

  it("offers no star before the caller's favorites in the workspace are held", async () => {
    const { card } = await cardOf(its.admin.workspaceRole, its.admin.projectRole, { held: false });
    expect(starOf(card)).toBeUndefined();
  });

  it("shows its star after its link's copy, its title leaving room for both", async () => {
    const { card, name } = await cardOf(its.member.workspaceRole, its.member.projectRole);
    const actions = /<div data-prevent-progress="[^"]*" class="[^"]*">([\s\S]*?)<\/div>/.exec(card)?.[1] ?? "";
    const names = [...actions.matchAll(/<button [^>]*aria-label="([^"]*)"/g)].map(([, label]) => label);
    expect(names).toEqual(["copy_link", `favorite_star.add ${name}`]);
    const title = /<div class="([^"]*)"><div class="flex flex-grow items-center gap-2\.5 truncate">/.exec(card)?.[1];
    expect(title?.split(" ")).toContain("pr-[84px]");
  });
});
