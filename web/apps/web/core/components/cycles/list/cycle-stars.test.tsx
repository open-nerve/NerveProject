// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Workspace } from "@nerve/api-client";
import { listedCycles } from "@/components/cycles/fake-cycle-lists";
import { signedIn } from "@/lib/auth/fake-tab";
import { favoritesTab, loadFavorites } from "@/store/favorites/fake-favorites";
import { rowOf } from "@/store/planning/fake-cycles";
import { cycleOf } from "@/store/project/fake-projects";
import { callerInWeb, its, type Caller } from "@/store/user/fake-permissions";
import type { IUserPermissionStore } from "@/store/user/permissions.store";
import { CyclesListItem } from "./cycles-list-item";

// A cycle's star in its row (M7/P7 spec 2.5, R9): offered to the workspace's admins and members once their favorites
// there are held, of a cycle not archived (an archived cycle's row, in the project's archive, has none), whatever their
// role in the project; just before its quick actions. The caller's permissions are the store's own
// (fake-permissions.ts), his favorites a real store over a fake nerve, the star the real one; the cycles a stand-in
// store's, and the avatars, the transfer and the quick actions stand-ins.

const held = vi.hoisted(() => ({
  cycles: undefined as unknown as ReturnType<typeof import("@/components/cycles/fake-cycle-lists").listedCycles>,
  permissions: undefined as IUserPermissionStore | undefined,
  workspace: undefined as Workspace | undefined,
  favorites: undefined as unknown as ReturnType<typeof import("@/store/favorites/fake-favorites").favoritesTab>,
}));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n-values"));
vi.mock("@/lib/auth/api-client", () => import("@/lib/auth/fake-tab"));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "x" }) }));
vi.mock("@/hooks/store/use-cycles", () => ({ useCycles: () => held.cycles }));
vi.mock("@/hooks/store/user", () => ({ useUserPermissions: () => held.permissions }));
vi.mock("@/hooks/store/use-workspace", () => ({
  useWorkspace: () => ({
    getWorkspaceBySlug: (slug: string) => (slug === held.workspace?.slug ? held.workspace : null),
  }),
}));
vi.mock("@/hooks/store/use-favorites", () => ({ useFavorites: () => held.favorites.store }));
vi.mock("@/hooks/use-route-workspace", () => ({ useRouteWorkspace: () => null }));
vi.mock("@/hooks/store/use-member", () => ({
  useMember: () => ({ project: { getProjectMemberDetails: () => null } }),
}));
vi.mock("@/components/assets/profile-image", () => ({ ProfileAvatar: () => null }));
vi.mock("@/components/cycles/transfer-issues", () => ({ TransferIssuesButton: () => null }));
vi.mock("@/components/cycles/quick-actions", () => ({
  CycleQuickActions: (props: { cycleId: string }) => (
    <button type="button" aria-label={`options of ${props.cycleId}`} />
  ),
}));
vi.mock("@/components/cycles/progress-sidebar/root", () => ({ CycleDetailsSidebar: () => null }));

let host: HTMLDivElement, root: ReturnType<typeof createRoot>;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(() => {
  vi.useFakeTimers();
  signedIn();
  held.favorites = favoritesTab();
  held.cycles = listedCycles();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.useRealTimers();
});

/**
 * The caller of a role in acme and in web, his favorites in acme held (an empty list) or not read, at web's cycles (or
 * its archive's): the row of the cycle Sprint, archived or not.
 */
async function shown(caller: Caller, { archived = false, listHeld = true } = {}) {
  const { permissions, acme, web } = await callerInWeb(caller.workspaceRole, caller.projectRole);
  Object.assign(held, { permissions, workspace: acme });
  if (listHeld) await loadFavorites(held.favorites.nerve, held.favorites.store, []);
  const sprint = cycleOf(web, "Sprint", {
    status: "completed",
    start_date: "2026-10-26",
    end_date: "2026-11-01",
    archived_at: archived ? "2026-11-02T09:00:00Z" : null,
  });
  held.cycles.show(archived ? "archive" : "cycles", web.id, [rowOf(sprint)]);
  const page = archived ? "archives/cycles" : "cycles";
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={[`/${acme.slug}/projects/${web.id}/${page}`]}>
        <Routes>
          <Route
            path={`:workspaceSlug/projects/:projectId/${page}`}
            element={<CyclesListItem cycleId={sprint.id} workspaceSlug={acme.slug} projectId={web.id} />}
          />
        </Routes>
      </MemoryRouter>
    )
  );
  return sprint;
}

/** The buttons the cycle's row shows, each by its name, in their order. */
const buttons = () =>
  [...host.querySelectorAll("button")].map((one) => one.getAttribute("aria-label") ?? one.textContent);
/** The star, by its name and whether it is pressed; undefined for none. */
const star = () => {
  const button = host.querySelector("button[aria-pressed]");
  return button ? [button.getAttribute("aria-label"), button.getAttribute("aria-pressed")] : undefined;
};

it.each<Caller & { starred: boolean }>([
  { ...its.admin, starred: true },
  { ...its.member, starred: true },
  { ...its.guestAdmin, starred: true },
  { who: "its guest who is the workspace's member", workspaceRole: 15, projectRole: 5, starred: true },
  { ...its.guest, starred: false },
])("offers $who a cycle's star when he is the workspace's admin or member", async (caller) => {
  await shown(caller);
  expect(star()).toEqual(caller.starred ? ["favorite_star.add Sprint", "false"] : undefined);
});

it("shows a cycle's star just before its quick actions", async () => {
  const sprint = await shown(its.member);
  expect(buttons().slice(-2)).toEqual(["favorite_star.add Sprint", `options of ${sprint.id}`]);
});

it("offers no star of an archived cycle, in the project's archive, even to its admin", async () => {
  const sprint = await shown(its.admin, { archived: true });
  expect(buttons()).toContain(`options of ${sprint.id}`);
  expect(star()).toBeUndefined();
});

it("offers no star before the caller's favorites in the workspace are held", async () => {
  await shown(its.admin, { listHeld: false });
  expect(star()).toBeUndefined();
});
