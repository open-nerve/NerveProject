// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Workspace } from "@nerve/api-client";
import { signedIn } from "@/lib/auth/fake-tab";
import { favoritesTab, loadFavorites } from "@/store/favorites/fake-favorites";
import { moduleRowOf } from "@/store/planning/fake-modules";
import { moduleOf } from "@/store/project/fake-projects";
import { callerInWeb, its, type Caller } from "@/store/user/fake-permissions";
import type { IUserPermissionStore } from "@/store/user/permissions.store";
import { listedModules } from "./fake-module-lists";
import { ModuleCardItem } from "./module-card-item";
import { ModuleListItem } from "./module-list-item";

// A module's star in its row and in its card (M7/P7 spec 2.5, R9): offered to the workspace's admins and members once
// their favorites there are held, of a module not archived, whatever their role in the project; just before its quick
// actions. The caller's permissions are the store's own (fake-permissions.ts), his favorites a
// real store over a fake nerve, the star the real one; the modules a stand-in store's, and the days' picker and the
// quick actions stand-ins that say which they are.

const held = vi.hoisted(() => ({
  modules: undefined as unknown as ReturnType<typeof import("./fake-module-lists").listedModules>,
  permissions: undefined as IUserPermissionStore | undefined,
  workspace: undefined as Workspace | undefined,
  favorites: undefined as unknown as ReturnType<typeof import("@/store/favorites/fake-favorites").favoritesTab>,
}));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n-values"));
vi.mock("@/lib/auth/api-client", () => import("@/lib/auth/fake-tab"));
vi.mock("@/hooks/store/use-modules", () => ({ useModules: () => held.modules }));
vi.mock("@/hooks/store/user", () => ({ useUserPermissions: () => held.permissions }));
vi.mock("@/hooks/store/use-workspace", () => ({
  useWorkspace: () => ({
    getWorkspaceBySlug: (slug: string) => (slug === held.workspace?.slug ? held.workspace : null),
  }),
}));
vi.mock("@/hooks/store/use-favorites", () => ({ useFavorites: () => held.favorites.store }));
vi.mock("@/hooks/use-route-workspace", () => ({ useRouteWorkspace: () => null }));
vi.mock("@/hooks/store/use-member", () => ({ useMember: () => ({ getUserDetails: () => undefined }) }));
vi.mock("@/components/assets/profile-image", () => ({ ProfileAvatar: () => null }));
vi.mock("@/components/dropdowns/date-range", () => ({
  DateRangeDropdown: () => <button type="button" aria-label="days" />,
}));
vi.mock("./quick-actions", () => ({
  ModuleQuickActions: (props: { moduleId: string }) => (
    <button type="button" aria-label={`options of ${props.moduleId}`} />
  ),
}));
vi.mock("./progress-sidebar", () => ({ ModuleDetailsSidebar: () => null }));
vi.mock("@/hooks/use-planning-reads", () => ({ usePlanningReads: () => ({ readable: true, listed: true }) }));

const KINDS = [
  { kind: "row", Item: ModuleListItem },
  { kind: "card", Item: ModuleCardItem },
] as const;

let host: HTMLDivElement, root: ReturnType<typeof createRoot>;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  signedIn();
  held.favorites = favoritesTab();
  held.modules = listedModules();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/**
 * The caller of a role in acme and in web, his favorites in acme held (an empty list) or not read, at web's modules (or
 * its archive's): the module Auth, archived or not, as its kind shows it.
 */
async function shown(caller: Caller, Item: (typeof KINDS)[number]["Item"], { archived = false, listHeld = true } = {}) {
  const { permissions, acme, web } = await callerInWeb(caller.workspaceRole, caller.projectRole);
  Object.assign(held, { permissions, workspace: acme });
  if (listHeld) await loadFavorites(held.favorites.nerve, held.favorites.store, []);
  const auth = moduleOf(web, "Auth", archived ? { status: "completed", archived_at: "2026-11-02T09:00:00Z" } : {});
  held.modules.show(archived ? "archive" : "modules", web.id, [moduleRowOf(auth)]);
  const page = archived ? "archives/modules" : "modules";
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={[`/${acme.slug}/projects/${web.id}/${page}`]}>
        <Routes>
          <Route
            path={`:workspaceSlug/projects/:projectId/${page}`}
            element={<Item moduleId={auth.id} workspaceSlug={acme.slug} projectId={web.id} />}
          />
        </Routes>
      </MemoryRouter>
    )
  );
  return auth;
}

/** The buttons the module's row or card shows, each by its name, in their order. */
const buttons = () =>
  [...host.querySelectorAll("button")].map((one) => one.getAttribute("aria-label") ?? one.textContent);
/** The star, by its name and whether it is pressed; undefined for none. */
const star = () => {
  const button = host.querySelector("button[aria-pressed]:not([aria-label^='project_modules.'])");
  return button ? [button.getAttribute("aria-label"), button.getAttribute("aria-pressed")] : undefined;
};

describe.each(KINDS)("a module's $kind", ({ Item }) => {
  it.each<Caller & { starred: boolean }>([
    { ...its.admin, starred: true },
    { ...its.member, starred: true },
    { ...its.guestAdmin, starred: true },
    { who: "its guest who is the workspace's member", workspaceRole: 15, projectRole: 5, starred: true },
    { ...its.guest, starred: false },
  ])("offers $who its star when he is the workspace's admin or member", async (caller) => {
    await shown(caller, Item);
    expect(star()).toEqual(caller.starred ? ["favorite_star.add Auth", "false"] : undefined);
  });

  it("shows its star last but its quick actions", async () => {
    const auth = await shown(its.member, Item);
    expect(buttons().slice(-2)).toEqual(["favorite_star.add Auth", `options of ${auth.id}`]);
  });

  it("offers no star of an archived module, even to its admin", async () => {
    await shown(its.admin, Item, { archived: true });
    expect(star()).toBeUndefined();
  });

  it("offers no star before the caller's favorites in the workspace are held", async () => {
    await shown(its.admin, Item, { listHeld: false });
    expect(star()).toBeUndefined();
  });
});
