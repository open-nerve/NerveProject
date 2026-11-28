// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Project, View, Workspace } from "@nerve/api-client";
import { signedIn } from "@/lib/auth/fake-tab";
import { favoritesTab, loadFavorites } from "@/store/favorites/fake-favorites";
import { callerInWeb, its, type Caller } from "@/store/user/fake-permissions";
import type { IUserPermissionStore } from "@/store/user/permissions.store";
import { ME, viewOf, workspaceViewOf } from "@/store/views/fake-views";
import type { ViewContainer } from "@/store/views/view-container";
import { ViewListItem } from "./view-list-item";

// A view's star in its row (M7/P7 spec 2.5, R9, R10): a project's view's and a workspace's own view's alike, in the row
// both lists share (ViewListItemAction), offered to the workspace's admins and members once their favorites there are
// held, whatever their role in the project; a workspace's own view by the same rule (its list shows only to them); just
// before the row's quick actions. The caller's permissions are the store's own (fake-permissions.ts), his favorites a
// real store over a fake nerve, the star the real one; the owner's avatar and the quick actions stand-ins.

const held = vi.hoisted(() => ({
  permissions: undefined as IUserPermissionStore | undefined,
  workspace: undefined as Workspace | undefined,
  favorites: undefined as unknown as ReturnType<typeof import("@/store/favorites/fake-favorites").favoritesTab>,
}));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n-values"));
vi.mock("@/lib/auth/api-client", () => import("@/lib/auth/fake-tab"));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "x" }) }));
vi.mock("@/hooks/store/user", () => ({ useUserPermissions: () => held.permissions }));
vi.mock("@/hooks/store/use-workspace", () => ({
  useWorkspace: () => ({
    getWorkspaceBySlug: (slug: string) => (slug === held.workspace?.slug ? held.workspace : null),
  }),
}));
vi.mock("@/hooks/store/use-favorites", () => ({ useFavorites: () => held.favorites.store }));
vi.mock("@/hooks/store/use-member", () => ({ useMember: () => ({ getUserDetails: () => undefined }) }));
vi.mock("@/hooks/use-route-workspace", () => ({ useRouteWorkspace: () => null }));
vi.mock("@/components/assets/profile-image", () => ({ ProfileAvatar: () => null }));
vi.mock("@/components/views/quick-actions", () => ({
  ViewQuickActions: (props: { viewId: string }) => <button type="button" aria-label={`options of ${props.viewId}`} />,
}));

let host: HTMLDivElement, root: ReturnType<typeof createRoot>;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(() => {
  vi.useFakeTimers();
  signedIn();
  held.favorites = favoritesTab();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.useRealTimers();
});

/** The two lists a view's row is in: web's views (a project's view), acme's own (a workspace's view). */
const lists = [
  {
    list: "web's views",
    path: (acme: Workspace, web: Project) => `/${acme.slug}/projects/${web.id}/views`,
    route: ":workspaceSlug/projects/:projectId/views",
    rowOf: (_acme: Workspace, web: Project): [View, ViewContainer] => [
      viewOf(web, "Bugs", ME),
      { kind: "project", projectId: web.id },
    ],
  },
  {
    list: "acme's own views",
    path: (acme: Workspace) => `/${acme.slug}/workspace-views`,
    route: ":workspaceSlug/workspace-views",
    rowOf: (acme: Workspace, _web: Project): [View, ViewContainer] => [
      workspaceViewOf(acme, "Bugs", ME),
      { kind: "workspace", workspaceId: acme.id, workspaceSlug: acme.slug },
    ],
  },
];

/**
 * The caller of a role in acme and in web, his favorites in acme held (an empty list) or not read, at the list: the row
 * of the view Bugs.
 */
async function shown(list: (typeof lists)[number], caller: Caller, { listHeld = true } = {}) {
  const { permissions, acme, web } = await callerInWeb(caller.workspaceRole, caller.projectRole);
  Object.assign(held, { permissions, workspace: acme });
  if (listHeld) await loadFavorites(held.favorites.nerve, held.favorites.store, []);
  const [view, container] = list.rowOf(acme, web);
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={[list.path(acme, web)]}>
        <Routes>
          <Route
            path={list.route}
            element={<ViewListItem view={view} workspaceSlug={acme.slug} container={container} />}
          />
        </Routes>
      </MemoryRouter>
    )
  );
  return view;
}

/** The buttons the view's row shows, each by its name, in their order. */
const buttons = () =>
  [...host.querySelectorAll("button")].map((one) => one.getAttribute("aria-label") ?? one.textContent);
/** The star, by its name and whether it is pressed; undefined for none. */
const star = () => {
  const button = host.querySelector("button[aria-pressed]");
  return button ? [button.getAttribute("aria-label"), button.getAttribute("aria-pressed")] : undefined;
};

const callers: (Caller & { starred: boolean })[] = [
  { ...its.admin, starred: true },
  { ...its.member, starred: true },
  { ...its.guestAdmin, starred: true },
  { who: "its guest who is the workspace's member", workspaceRole: 15, projectRole: 5, starred: true },
  { ...its.guest, starred: false },
];

describe.each(lists)("a view's row in $list", (list) => {
  it.each(callers)(
    "offers $who its star when he is the workspace's admin or member",
    async ({ starred, ...caller }) => {
      await shown(list, caller);
      expect(star()).toEqual(starred ? ["favorite_star.add Bugs", "false"] : undefined);
    }
  );

  it("shows its star just before its quick actions", async () => {
    const view = await shown(list, its.member);
    expect(buttons().slice(-2)).toEqual(["favorite_star.add Bugs", `options of ${view.id}`]);
  });

  it("offers no star before the caller's favorites in the workspace are held", async () => {
    const view = await shown(list, its.admin, { listHeld: false });
    expect(buttons()).toContain(`options of ${view.id}`);
    expect(star()).toBeUndefined();
  });
});
