/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { beforeEach, expect, it, vi } from "vitest";
import { json } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { emptyStores, stores } from "@/hooks/store/fake-store-hooks";
import { drawnOnce } from "@/lib/fake-component";
import { fetchHanded, handed, response } from "@/lib/fake-session-swr";
import {
  acme,
  favoriteFolder,
  favoriteOfTarget,
  favoritesTab,
  listOf,
  shownFavorites,
} from "@/store/favorites/fake-favorites";
import { workspaceOf } from "@/store/workspace/fake-workspaces";
import { useFavoritesRead } from "./use-favorites-read";

// The sidebar's read of the caller's favorites in the route's workspace (M7/P7 spec 2.2, R2): the workspace by the
// route's slug, the caller's role there by the slug; its admins and members read them, keyed by the workspace's id and
// its slug (the store holds them by the id, nerve names the workspace by the slug); its guests, one with no role there
// and a workspace the caller's list does not hold read nothing, and are given nothing. What it gives: the workspace,
// the tree the store holds, the read's error and its retry. The hook runs in a component drawn once, with
// fake-store-hooks.ts and fake-session-swr.ts; the store is a real favorites store over a fake nerve. A real SWR's
// mount is the sidebar's test.

const tab = vi.hoisted(() => ({ current: undefined as unknown as ReturnType<typeof favoritesTab> }));
vi.mock("@/lib/use-session-swr", () => import("@/lib/fake-session-swr"));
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
  handed.length = 0;
  response.current = {};
  tab.current = favoritesTab();
});

const [ADMIN, MEMBER, GUEST] = [20, 15, 5] as const;
/** What the sidebar's read gives on a page of the workspace the route names, or of none. */
const favoritesRead = (workspaceSlug: string | undefined) => drawnOnce(() => useFavoritesRead(workspaceSlug));

it.each([
  ["an admin", ADMIN],
  ["a member", MEMBER],
] as const)(
  "%s reads the route's workspace's favorites, keyed by its id and its slug, into the store",
  async (_who, role) => {
    stores.workspaces = [workspaceOf("acme", { role }), workspaceOf("beta", { role: ADMIN })];
    const read = favoritesRead("acme");
    expect(handed.map(([fetch]) => fetch)).toEqual([["FAVORITES", acme.id, "acme"]]);
    expect(read?.workspace).toEqual({ id: acme.id, slug: "acme" });
    expect(read?.tree).toBeUndefined();

    const { nerve, store } = tab.current;
    const fetched = fetchHanded();
    await until(() => nerve.calls.length === 1, "the read");
    expect(nerve.calls[0]).toMatchObject({ method: "GET", path: listOf(acme) });
    const later = favoriteFolder("Later");
    const web = favoriteOfTarget("project", "p-web", "p-web", { sequence: 75535 });
    nerve.calls[0]!.answer(json(200, { data: [later, web] }));
    await fetched;
    expect(shownFavorites(store)).toEqual([web, later]);
    expect(favoritesRead("acme")?.tree).toEqual(store.getFavoriteTree(acme.id));
  }
);

it.each([
  ["a guest", [workspaceOf("acme", { role: GUEST })]],
  ["one whose list holds no such workspace", [workspaceOf("beta", { role: ADMIN })]],
  ["one whose workspaces are not fetched yet", undefined],
])("%s reads nothing and is given nothing", (_who, workspaces) => {
  stores.workspaces = workspaces;
  expect(favoritesRead("acme")).toBeUndefined();
  expect(handed.map(([fetch]) => fetch)).toEqual([null]);
});

it("reads nothing on a page of no workspace", () => {
  stores.workspaces = [workspaceOf("acme", { role: ADMIN })];
  expect(favoritesRead(undefined)).toBeUndefined();
  expect(handed.map(([fetch]) => fetch)).toEqual([null]);
});

it("gives the read's error, and its retry, which reads again", () => {
  stores.workspaces = [workspaceOf("acme", { role: MEMBER })];
  const mutate = vi.fn();
  const refused = new Error("refused");
  response.current = { error: refused, mutate };
  const read = favoritesRead("acme");
  expect(read?.error).toBe(refused);
  read?.retry();
  expect(mutate).toHaveBeenCalledTimes(1);
});
