/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { beforeEach, expect, it, vi } from "vitest";
import type { WorkspaceRole } from "@nerve/api-client";
import { emptyStores, stores } from "@/hooks/store/fake-store-hooks";
import { drawnOnce } from "@/lib/fake-component";
import { acme, beta, favoriteOfTarget, favoritesTab, loadFavorites } from "@/store/favorites/fake-favorites";
import { workspaceOf } from "@/store/workspace/fake-workspaces";
import { useFavoritesOffered } from "./use-favorites-offered";

// Where the stars, the palette's command and the favorites filter are offered (M7/P7 spec 2.2, 2.5, R9): in the route's
// workspace, to its admins and members, once the store holds their favorites there, an empty list too; never to its
// guests, nor to one with no role there, nor before the list is held, so that no star is offered that can only fail.
// What is offered is the workspace's id, which holds the list. The hook runs in a component drawn once, with
// fake-store-hooks.ts; the store is a real favorites store over a fake nerve, the role the workspace's as the caller's list gives it.

const tab = vi.hoisted(() => ({ current: undefined as unknown as ReturnType<typeof favoritesTab> }));
vi.mock("@/hooks/store/use-workspace", () => import("@/hooks/store/fake-store-hooks"));
vi.mock("@/hooks/store/use-favorites", () => ({ useFavorites: () => tab.current.store }));
vi.mock("@/hooks/store/user", async () => {
  const { stores: held } = await import("@/hooks/store/fake-store-hooks");
  return {
    useUserPermissions: () => ({
      getWorkspaceRoleByWorkspaceSlug: (slug: string) => held.workspaces?.find((one) => one.slug === slug)?.role,
    }),
  };
});

beforeEach(() => {
  vi.useFakeTimers();
  emptyStores();
  tab.current = favoritesTab();
});

const [ADMIN, MEMBER, GUEST] = [20, 15, 5] as const;
const web = favoriteOfTarget("project", "p-web", "p-web");
/** The workspace a page of the route's is offered the stars in. */
const offeredOn = (workspaceSlug: string | undefined) => drawnOnce(() => useFavoritesOffered(workspaceSlug));

it.each<[string, WorkspaceRole, boolean, string | undefined]>([
  ["an admin, his list held", ADMIN, true, acme.id],
  ["a member, his list held", MEMBER, true, acme.id],
  ["a guest", GUEST, true, undefined],
  ["an admin, his list not held yet", ADMIN, false, undefined],
  ["a member, his list not held yet", MEMBER, false, undefined],
])("offers %s the route's workspace by its id, or nothing", async (_who, role, held, offered) => {
  stores.workspaces = [workspaceOf("acme", { role }), workspaceOf("beta", { role: ADMIN })];
  const { nerve, store } = tab.current;
  if (held) await loadFavorites(nerve, store, [web]);
  expect(offeredOn("acme")).toBe(offered);
});

it("offers a list held empty: a star is of the targets not favored yet", async () => {
  stores.workspaces = [workspaceOf("acme", { role: MEMBER })];
  const { nerve, store } = tab.current;
  await loadFavorites(nerve, store, []);
  expect(offeredOn("acme")).toBe(acme.id);
});

it("offers nothing for a workspace whose list is not held, another's being held", async () => {
  stores.workspaces = [workspaceOf("acme", { role: ADMIN }), workspaceOf("beta", { role: ADMIN })];
  const { nerve, store } = tab.current;
  await loadFavorites(nerve, store, [], beta);
  expect([offeredOn("acme"), offeredOn("beta")]).toEqual([undefined, beta.id]);
});

it.each([
  ["one whose list holds no such workspace", [workspaceOf("beta", { role: ADMIN })]],
  ["one whose workspaces are not fetched yet", undefined],
])("offers nothing to %s", async (_who, workspaces) => {
  stores.workspaces = workspaces;
  const { nerve, store } = tab.current;
  await loadFavorites(nerve, store, [web]);
  expect(offeredOn("acme")).toBeUndefined();
});

it("offers nothing on a page of no workspace", () => {
  stores.workspaces = [workspaceOf("acme", { role: ADMIN })];
  expect(offeredOn(undefined)).toBeUndefined();
});
