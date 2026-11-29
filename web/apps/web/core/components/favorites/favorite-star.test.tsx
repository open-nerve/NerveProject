// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Link, MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Favorite, WorkspaceRole } from "@nerve/api-client";
import { IS_FAVORITE_MENU_OPEN } from "@nerve/constants";
import { emptyStores, stores } from "@/hooks/store/fake-store-hooks";
import { json, noContent, problem } from "@/lib/auth/fake-nerve";
import { track, until } from "@/lib/auth/fake-time";
import { signedIn, switchAccount } from "@/lib/auth/fake-tab";
import { toasts } from "@/lib/fake-toast";
import { acme, at, favoriteOfTarget, favoritesTab, listOf, loadFavorites } from "@/store/favorites/fake-favorites";
import { workspaceOf } from "@/store/workspace/fake-workspaces";
import { FavoriteStar } from "./favorite-star";

// A target's star (M7/P7 spec 2.5, R9): offered in the route's workspace to its admins and members once their list is
// held, where the host offers it; a button of its own, named by its row, pressed while the row is favored. Pressed, it
// favors the target or removes its favorite, as the list holds it then, and waits until nerve answers, as it does while
// the sidebar removes the row's favorite: out of use (aria-disabled), it keeps the focus and takes no press; it then
// says so, or why nerve refused, and opens the sidebar's favorites once it added one, while the tab is in the session it
// was sent in. Its press is its own: the row's link is not followed, nor the row reached. The store is a real favorites store over a fake nerve, the workspace and the
// caller's role there as the caller's list gives them (fake-store-hooks.ts); a text is its key and its values.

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
vi.mock("@/lib/auth/api-client", () => import("@/lib/auth/fake-tab"));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n-values"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const [ADMIN, MEMBER, GUEST] = [20, 15, 5] as const;
const web = favoriteOfTarget("project", "p-web", "p-web", { name: "Web" });
const rowPressed = vi.fn();
let host: HTMLDivElement | undefined, root: Root | undefined;

beforeEach(() => {
  vi.useFakeTimers();
  signedIn();
  emptyStores();
  toasts.length = 0;
  rowPressed.mockClear();
  window.localStorage.clear();
  tab.current = favoritesTab();
});
afterEach(async () => {
  await act(async () => root?.unmount());
  host?.remove();
  vi.useRealTimers();
});

/** Lets the page's timers and promises run. */
const settle = () => act(async () => vi.advanceTimersByTimeAsync(50));

/**
 * The caller of role in acme, whose list nerve answered as held (none: not read), at acme's projects page: the star of
 * the project web in its row, a link to web's work items, as offered says.
 */
async function mounted(role: WorkspaceRole, held: Favorite[] | undefined, offered = true) {
  stores.workspaces = [workspaceOf("acme", { role })];
  const { nerve, store } = tab.current;
  if (held) await loadFavorites(nerve, store, held);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <MemoryRouter initialEntries={["/acme/projects"]}>
        <Routes>
          <Route
            path="/:workspaceSlug/projects"
            element={
              <div role="presentation" onClick={rowPressed}>
                <Link to="/acme/projects/p-web/issues">
                  Web
                  <FavoriteStar kind="project" entityId="p-web" name="Web" offered={offered} />
                </Link>
              </div>
            }
          />
          <Route path="/:workspaceSlug/projects/:projectId/issues" element={<p>web&apos;s work items</p>} />
        </Routes>
      </MemoryRouter>
    )
  );
  return tab.current;
}

const star = () => host?.querySelector<HTMLButtonElement>("button") ?? null;
/** Whether the star is out of use: aria-disabled, never the native disabled, which takes the focus away from it. */
const outOfUse = (button: HTMLButtonElement) =>
  button.disabled ? "natively disabled" : button.getAttribute("aria-disabled") === "true";
const shown = () => {
  const button = star();
  return button && [button.getAttribute("aria-label"), button.getAttribute("aria-pressed"), outOfUse(button)];
};
const press = () => act(async () => star()?.click());
const opened = () => JSON.parse(window.localStorage.getItem(IS_FAVORITE_MENU_OPEN) ?? "null") as boolean | null;
/** The k-th request, once the star sent it: its method, its path and its body. */
async function request(k: number) {
  const { nerve } = tab.current;
  await until(() => nerve.calls.length > k, `request ${k}`);
  const { method, path, body } = nerve.calls[k]!;
  return [method, path, body];
}
async function answer(k: number, response: Response) {
  await act(async () => tab.current.nerve.calls[k]!.answer(response));
  await settle();
}

it.each<[string, WorkspaceRole, Favorite[] | undefined, boolean, boolean]>([
  ["a member whose list is held", MEMBER, [], true, true],
  ["an admin whose list is held", ADMIN, [web], true, true],
  ["a guest", GUEST, [], true, false],
  ["a member whose list is not held yet", MEMBER, undefined, true, false],
  ["a member, where the host offers none", MEMBER, [], false, false],
])("shows %s a star or none", async (_who, role, held, offered, starred) => {
  await mounted(role, held, offered);
  expect(star() !== null).toBe(starred);
});

it("shows its star once the list nerve answers is held", async () => {
  const { nerve, store } = await mounted(MEMBER, undefined);
  expect(star()).toBeNull();
  await act(async () => void (await loadFavorites(nerve, store, [])));
  expect(shown()).toEqual(["favorite_star.add Web", "false", false]);
});

it("is a button of its own, named by its row, pressed while the row is favored", async () => {
  await mounted(MEMBER, []);
  expect(star()?.getAttribute("type")).toBe("button");
  expect(shown()).toEqual(["favorite_star.add Web", "false", false]);
  await act(async () => root?.unmount());
  host?.remove();
  tab.current = favoritesTab();
  await mounted(MEMBER, [web]);
  expect(shown()).toEqual(["favorite_star.remove Web", "true", false]);
});

it("favors its target when pressed, aria-disabled until nerve answers; then says so and opens the sidebar's favorites", async () => {
  await mounted(MEMBER, []);
  await press();
  expect(await request(1)).toEqual(["POST", listOf(acme), { entity_type: "project", entity_id: "p-web" }]);
  await settle();
  expect([shown(), toasts, opened()]).toEqual([["favorite_star.add Web", "false", true], [], null]);
  await answer(1, json(201, web));
  expect(shown()).toEqual(["favorite_star.remove Web", "true", false]);
  expect(toasts).toEqual([{ type: "success", title: "success", message: "favorite_created_successfully" }]);
  expect(opened()).toBe(true);
});

it("removes its target's favorite when pressed while favored, aria-disabled until nerve answers; then says so", async () => {
  await mounted(MEMBER, [web]);
  await press();
  expect(await request(1)).toEqual(["DELETE", at(web), undefined]);
  await settle();
  expect(shown()).toEqual(["favorite_star.remove Web", "true", true]);
  await answer(1, noContent());
  expect(shown()).toEqual(["favorite_star.add Web", "false", false]);
  expect([toasts, opened()]).toEqual([
    [{ type: "success", title: "success", message: "favorite_removed_successfully" }],
    null,
  ]);
});

it.each<[string, Favorite[], string]>([
  ["its favoring", [], "favorite_star.add Web"],
  ["its favorite's removal", [web], "favorite_star.remove Web"],
])("says why nerve refused %s, its row as it was and the sidebar's favorites too", async (_change, held, name) => {
  await mounted(MEMBER, held);
  const before = shown();
  await press();
  await request(1);
  await answer(1, problem(403, "forbidden"));
  expect(shown()).toEqual(before);
  expect(before?.[0]).toBe(name);
  expect([toasts, opened()]).toEqual([[{ type: "error", title: "toast.error", message: "errors.forbidden" }], null]);
});

it("waits, aria-disabled, while the sidebar removes its row's favorite", async () => {
  const { store } = await mounted(MEMBER, [web]);
  let removing: ReturnType<typeof track> | undefined;
  await act(async () => {
    removing = track(store.removeFavorite(acme, web.id));
  });
  expect(await request(1)).toEqual(["DELETE", at(web), undefined]);
  await settle();
  expect(shown()).toEqual(["favorite_star.remove Web", "true", true]);
  await answer(1, noContent());
  expect([removing?.settled, shown()]).toEqual([true, ["favorite_star.add Web", "false", false]]);
});

it("takes no press while its change is out, by the pointer or by Enter, and keeps the focus: one request, said once", async () => {
  await mounted(MEMBER, []);
  star()?.focus();
  await press();
  expect(await request(1)).toEqual(["POST", listOf(acme), { entity_type: "project", entity_id: "p-web" }]);
  await settle();
  expect(shown()).toEqual(["favorite_star.add Web", "false", true]);
  // pressed again while nerve has not answered: a click, and Enter (a button's keyboard activation is its click)
  await press();
  await act(async () => {
    star()?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    star()?.click();
  });
  await settle();
  expect(document.activeElement).toBe(star());
  await answer(1, json(201, web));
  expect(tab.current.nerve.calls.map(({ method }) => method)).toEqual(["GET", "POST"]);
  expect(shown()).toEqual(["favorite_star.remove Web", "true", false]);
  expect(toasts).toEqual([{ type: "success", title: "success", message: "favorite_created_successfully" }]);
  expect([document.activeElement === star(), rowPressed.mock.calls.length]).toEqual([true, 0]);
});

it("is pressed alone: its row's link is not followed, nor the row reached", async () => {
  await mounted(MEMBER, []);
  await press();
  await request(1);
  await answer(1, json(201, web));
  expect(host?.textContent).not.toContain("web's work items");
  expect(rowPressed).not.toHaveBeenCalled();
  expect(shown()).toEqual(["favorite_star.remove Web", "true", false]);
});

it("says nothing and opens nothing once the tab is another account's", async () => {
  await mounted(MEMBER, []);
  await press();
  await request(1);
  switchAccount();
  await answer(1, json(201, web));
  expect([toasts, opened()]).toEqual([[], null]);
});
