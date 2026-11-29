// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { IS_FAVORITE_MENU_OPEN } from "@nerve/constants";
import { AppSidebar } from "@/app/(all)/[workspaceSlug]/(projects)/sidebar";
import { json, noContent, problem } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { signedIn } from "@/lib/auth/fake-tab";
import { toasts } from "@/lib/fake-toast";
import { acme, at, favoriteFolder, favoriteOfTarget } from "@/store/favorites/fake-favorites";
import {
  answerRead,
  buttonNamed,
  mount,
  newTab,
  press,
  settle,
  shown,
  shownLinks,
  shownNames,
  sidebar,
  toggle,
  unmount,
} from "./fake-favorites-sidebar";

// The sidebar's favorites section (M7/P7 spec 2.3, R5–R8): one toggle, named Favorites, says whether it is open, which
// the browser keeps (closed at first); a new folder is offered where the pointer or the focus is in the section. Its
// rows: the tree in nerve's order, each a link to its target's page, a folder a toggle of the favorites it holds; each
// row's menu is named by the row, and removes it, saying so, or saying why not; a folder's renames it in its line and
// removes it with what it holds. A folder's line, closed by Escape or by nerve's answer, gives the focus back to what
// opened it: the new folder, or the folder's menu (its line's own half is favorite-folder-form.test.tsx's). The
// sidebar's other parts, and the stores of the targets, are
// fake-favorites-sidebar.tsx's; the favorites store, SWR and HTTP are real; a text is its key and its values.

vi.mock("@/hooks/store/use-favorites", () => import("./fake-favorites-sidebar"));
vi.mock("@/hooks/store/use-workspace", () => import("./fake-favorites-sidebar"));
vi.mock("@/hooks/store/user", () => import("./fake-favorites-sidebar"));
vi.mock("@/hooks/store/use-project", () => import("./fake-favorites-sidebar"));
vi.mock("@/hooks/store/use-cycles", () => import("./fake-favorites-sidebar"));
vi.mock("@/hooks/store/use-modules", () => import("./fake-favorites-sidebar"));
vi.mock("@/hooks/store/use-views", () => import("./fake-favorites-sidebar"));
vi.mock("@/hooks/store/use-app-theme", () => import("./fake-favorites-sidebar"));
vi.mock("@/hooks/use-platform-os", () => import("./fake-favorites-sidebar"));
vi.mock("@/lib/auth/use-session", () => import("./fake-favorites-sidebar"));
vi.mock("@/components/sidebar/sidebar-wrapper", () => import("./fake-favorites-sidebar"));
vi.mock("@/components/workspace/sidebar/sidebar-menu-items", () => import("./fake-favorites-sidebar"));
vi.mock("@/components/workspace/sidebar/projects-list", () => import("./fake-favorites-sidebar"));
vi.mock("@/components/workspace/sidebar/quick-actions", () => import("./fake-favorites-sidebar"));
vi.mock("@/lib/auth/api-client", () => import("@/lib/auth/fake-tab"));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n-values"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));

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
  vi.spyOn(Element.prototype, "getAnimations").mockReturnValue([]);
  signedIn();
  toasts.length = 0;
  newTab(15);
});
afterEach(async () => {
  await unmount();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

// Later, a folder, holds Sprint (a cycle) and Board (a workspace's view); Web (a project) is at the top, below it.
const later = favoriteFolder("Later", { id: "f-later", sequence: 75535 });
const sprint = favoriteOfTarget("cycle", "c-sprint", "p-web", { name: "Sprint", parent_id: later.id, sequence: 10000 });
const board = favoriteOfTarget("view", "v-board", null, { name: "Board", parent_id: later.id, sequence: 20000 });
const web = favoriteOfTarget("project", "p-web", "p-web", { name: "Web", sequence: 65535 });
const listed = [later, board, sprint, web];

/** Mounts the sidebar on the list nerve answers, and opens the section. */
async function opened(list = listed) {
  await mount(AppSidebar);
  await answerRead(0, list);
  if (toggle()?.getAttribute("aria-expanded") !== "true") await press(toggle());
}
/** The requests sent since the list was read. */
const sent = () => sidebar.tab.nerve.calls.slice(1);
/** Opens the menu of the button named name: its items. */
async function menu(name: string) {
  const button = buttonNamed(name);
  await act(async () => {
    button?.focus();
    button?.click();
  });
  await settle();
  const items = document.getElementById(button?.getAttribute("aria-controls") ?? "");
  return [...(items?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
}
async function choose(name: string, item: string) {
  const chosen = (await menu(name)).find((one) => one.textContent?.trim() === item);
  if (!chosen) throw new Error(`the menu ${name} offers no ${item}`);
  await press(chosen);
  await settle();
}

it("has one toggle, named favorites, that says whether it is open, closed at first; the browser keeps it open", async () => {
  await mount(AppSidebar);
  await answerRead(0, listed);
  expect(toggle()?.getAttribute("aria-expanded")).toBe("false");
  expect(shownNames()).toEqual([]);
  await press(toggle());
  expect(toggle()?.getAttribute("aria-expanded")).toBe("true");
  expect(JSON.parse(window.localStorage.getItem(IS_FAVORITE_MENU_OPEN) ?? "null")).toBe(true);
  await unmount();
  await mount(AppSidebar);
  expect(toggle()?.getAttribute("aria-expanded")).toBe("true");
  expect(shownNames()).toEqual(["Later", "Web"]);
});

it("lists the tree in nerve's order, each row a link to its target's page, a folder a toggle of what it holds", async () => {
  await opened();
  const folder = buttonNamed("Later")!;
  expect(folder.getAttribute("aria-expanded")).toBe("false");
  await press(folder);
  expect(folder.getAttribute("aria-expanded")).toBe("true");
  expect(shownNames()).toEqual(["Later", "Board", "Sprint", "Web"]);
  expect(shownLinks()).toEqual([
    "/acme/workspace-views/v-board",
    "/acme/projects/p-web/cycles/c-sprint",
    "/acme/projects/p-web/issues",
  ]);
});

it("offers a new folder where the pointer or the focus is in the section, which opens it with the folder's line first", async () => {
  await mount(AppSidebar);
  await answerRead(0, listed);
  const create = buttonNamed("aria_labels.projects_sidebar.create_favorites_folder")!;
  expect(create.className).toMatch(/group-hover\/favorites:opacity-100/);
  expect(create.className).toMatch(/group-focus-within\/favorites:opacity-100/);
  await press(create);
  expect(toggle()?.getAttribute("aria-expanded")).toBe("true");
  const line = shown().querySelector<HTMLInputElement>(
    'input[aria-label="aria_labels.projects_sidebar.enter_folder_name"]'
  );
  expect(line).not.toBeNull();
  expect(document.activeElement).toBe(line);
});

it("names each row's menu by the row; its removal sends the favorite's deletion, says so, and the row goes", async () => {
  await opened();
  await choose("common.item_options Web", "favorite_item.remove");
  await until(() => sent().length === 1, "the deletion");
  expect(sent()[0]).toMatchObject({ method: "DELETE", path: at(web) });
  await act(async () => sent()[0]!.answer(noContent()));
  await settle();
  expect(toasts).toEqual([{ type: "success", title: "success", message: "favorite_removed_successfully" }]);
  expect(shownNames()).toEqual(["Later"]);
});

it("says why nerve refused a row's removal, and keeps the row", async () => {
  await opened();
  await choose("common.item_options Web", "favorite_item.remove");
  await until(() => sent().length === 1, "the deletion");
  await act(async () => sent()[0]!.answer(problem(403, "forbidden")));
  await settle();
  expect(toasts.map(({ type }) => type)).toEqual(["error"]);
  expect(shownNames()).toEqual(["Later", "Web"]);
});

it("removes a folder with the favorites it holds, by its menu, in one deletion, without asking", async () => {
  await opened();
  await choose("common.item_options Later", "favorite_folder.remove");
  await until(() => sent().length === 1, "the deletion");
  expect(sent()).toMatchObject([{ method: "DELETE", path: at(later) }]);
  await act(async () => sent()[0]!.answer(noContent()));
  await settle();
  expect(shownNames()).toEqual(["Web"]);
  expect(sidebar.tab.store.lists.get(acme.id)).toEqual([web]);
});

it("renames a folder in its line, which holds its name, by its menu", async () => {
  await opened();
  await choose("common.item_options Later", "favorite_folder.rename");
  const line = shown().querySelector<HTMLInputElement>(
    'input[aria-label="aria_labels.projects_sidebar.enter_folder_name"]'
  );
  expect(line?.value).toBe("Later");
  expect(buttonNamed("Later")).toBeUndefined();
});

/** The folder's line, while it shows. */
const line = () =>
  shown().querySelector<HTMLInputElement>('input[aria-label="aria_labels.projects_sidebar.enter_folder_name"]');
/** Types name into the folder's line and submits it by Enter, as the form does. */
async function named(name: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(line(), name);
    line()!.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => {
    line()!.form!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
}
/** Presses Escape where the focus is. */
const escape = () =>
  act(async () => {
    document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });

it("gives the focus back to the new folder as its line closes, by Escape and once nerve made the folder", async () => {
  await opened();
  const create = buttonNamed("aria_labels.projects_sidebar.create_favorites_folder")!;
  await act(async () => create.focus());
  await press(create);
  expect(document.activeElement).toBe(line());
  await escape();
  expect(line()).toBeNull();
  expect(document.activeElement).toBe(create);
  await press(create);
  await named("Soon");
  await until(() => sent().length === 1, "the creation");
  await act(async () => sent()[0]!.answer(json(201, favoriteFolder("Soon", { id: "f-soon", sequence: 85535 }))));
  await settle();
  expect(line()).toBeNull();
  expect(document.activeElement).toBe(create);
});

it("gives the focus back to the folder's menu once nerve renamed it, the row drawn as with its menu closed", async () => {
  await opened();
  await choose("common.item_options Later", "favorite_folder.rename");
  expect(document.activeElement).toBe(line());
  await named("Someday");
  await until(() => sent().length === 1, "the rename");
  await act(async () => sent()[0]!.answer(json(200, { ...later, name: "Someday" })));
  await settle();
  expect(line()).toBeNull();
  const options = buttonNamed("common.item_options Someday");
  expect(document.activeElement).toBe(options);
  // no menu open: the row's background is not the open menu's, its options shown by the pointer or the focus alone
  const row = buttonNamed("Someday")?.parentElement;
  const menuShown = options?.closest('[data-main-menu="true"]');
  expect([row?.classList.contains("bg-surface-2"), menuShown?.classList.contains("opacity-100")]).toEqual([
    false,
    false,
  ]);
});
