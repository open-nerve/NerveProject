/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { expect, type Locator, type Page, type TestInfo } from "@playwright/test";

import {
  addProjectMembers,
  changeProject,
  createProject,
  createWorkspace,
  inviteAndAccept,
  slugFor,
  type Api,
} from "./api";
import type { PageWatch } from "./browser";
import { createCycle } from "./cycles";
import type { Database } from "./db";
import {
  createFavorite,
  favoriteCalls,
  favoriteOf,
  favoriteRows,
  type Favorite,
  type FavoriteCreate,
} from "./favorites";
import { createModule } from "./modules";
import { FAVORITES, valued } from "./mounts";
import { person } from "./notification-pages";
import { dragOnto } from "./project-pages";
import { sentHeld } from "./settings-pages";
import { createProjectView, createWorkspaceView } from "./views";

// The sidebar's favorites and the stars of their targets (M7/P7 spec 2.3–2.5, 2.13), as a person uses them: the
// world of their stories, the favorites section of the main sidebar (its copy for peeking holds a second, inert) with
// its rows, folders, menus and drops, a target's star, and the favorites' addresses and rows. What other pages'
// stories share (toast, recordApi, sentHeld, person, dragOnto…) is imported from there; the calls are favorites.ts's.

/**
 * The world of the favorites pages' stories: alice's workspace Acme, of which bob and nia are members and gus a guest,
 * each named; its project Web, alice's, its cycles, modules and views turned on, of which bob is a member and nia and
 * gus guests; Web's cycle Sprint, a draft (an upcoming one, listed open), its module Core and alice's view of it,
 * Triage; and alice's view of Acme's own, Roadmap.
 */
export async function favoritesWorld(api: Api, testInfo: TestInfo) {
  const [alice, bob, nia, gus] = await Promise.all([
    person(api, testInfo, "alice", "Alice"),
    person(api, testInfo, "bob", "Bob"),
    person(api, testInfo, "nia", "Nia"),
    person(api, testInfo, "gus", "Gus"),
  ]);
  const slug = slugFor(testInfo);
  const acme = await createWorkspace(api, alice.token, { name: "Acme", slug });
  // one after another: each invitation is the workspace admin's write
  await inviteAndAccept(api, alice.token, slug, { email: bob.email, token: bob.token }, 15);
  await inviteAndAccept(api, alice.token, slug, { email: nia.email, token: nia.token }, 15);
  await inviteAndAccept(api, alice.token, slug, { email: gus.email, token: gus.token }, 5);
  const web = await createProject(api, alice.token, slug, { name: "Web", identifier: "WEB" });
  await addProjectMembers(api, alice.token, web.id, [
    { member_id: bob.id, role: 15 },
    { member_id: nia.id, role: 5 },
    { member_id: gus.id, role: 5 },
  ]);
  const turned = await changeProject(api, alice.token, web.id, {
    cycle_view: true,
    module_view: true,
    issue_views_view: true,
  });
  expect(turned.status, "Web's cycles, modules and views turned on").toBe(200);
  const [sprint, core, triage, roadmap] = await Promise.all([
    createCycle(api, alice.token, web.id, { name: "Sprint" }),
    createModule(api, alice.token, web.id, { name: "Core" }),
    createProjectView(api, alice.token, web.id, { name: "Triage" }),
    createWorkspaceView(api, alice.token, slug, { name: "Roadmap" }),
  ]);
  return { alice, bob, nia, gus, slug, acme, web, sprint, core, triage, roadmap };
}

/**
 * Favors body's target, or makes its folder, as the caller of token in the workspace of slug through the API, then
 * places it at sequence when given (an update of its sequence alone); gives it as nerve answered last.
 */
export async function favor(
  api: Api,
  token: string,
  slug: string,
  body: FavoriteCreate,
  sequence?: number
): Promise<Favorite> {
  const made = await createFavorite(api, token, slug, body);
  if (sequence === undefined) return made;
  return favoriteOf(await favoriteCalls(api).update(token, made.id, { sequence }), 200);
}

/** The favorites' list of the workspace of slug, and its writes: as the page sends them, the address of each. */
export function favoritesPath(slug: string): string {
  return `/api/v0/workspaces/${slug}/favorites`;
}

/** The address of the favorite of id, which the page changes and removes. */
export function favoritePath(id: string): string {
  return `/api/v0/favorites/${id}`;
}

/** How many reads of the caller's favorites in the workspace of slug watch saw the page send. */
export function favoritesReads(watch: PageWatch, slug: string): number {
  const read = new Set(FAVORITES.map((request) => valued(request, { [slug]: "{slug}" })));
  return watch.apiRequests.filter((request) => read.has(request)).length;
}

/** The app's main sidebar on page: its copy for peeking, inert, holds the same controls once more. */
export function mainSidebar(page: Page): Locator {
  return page.getByRole("complementary", { name: "Main sidebar", exact: true });
}

/** The favorites section of the main sidebar: its header, and what it lists while it is open. */
export function favoritesSection(page: Page): Locator {
  return mainSidebar(page).locator('[class~="group/favorites"]');
}

/** The section's one toggle, named Favorites, which says whether the section is open. */
export function favoritesToggle(page: Page): Locator {
  return mainSidebar(page).getByRole("button", { name: "Favorites", exact: true });
}

/** The section's header, the toggle's line, on which a favorite dropped leaves its folder. */
export function favoritesHeader(page: Page): Locator {
  return favoritesSection(page).locator(":scope > div").first();
}

/** The section's button that makes a folder: shown while the pointer or the focus is in the section. */
export function newFolderButton(page: Page): Locator {
  return favoritesSection(page).getByRole("button", { name: "Create favorites folder", exact: true });
}

/** The line in which a folder's name is made or changed, by its name. */
export function folderField(page: Page): Locator {
  return favoritesSection(page).getByRole("textbox", { name: "Enter folder name", exact: true });
}

/** A folder's toggle in the section, named by the folder, which opens and closes what it holds. */
export function folderToggle(page: Page, name: string): Locator {
  return favoritesSection(page).getByRole("button", { name, exact: true });
}

/** The line of the folder of name: its grip, its toggle and its menu; a drop on it by its top, middle or bottom. */
export function folderRow(page: Page, name: string): Locator {
  const toggle = page.getByRole("button", { name, exact: true });
  return favoritesSection(page).locator("div.relative").filter({ has: toggle }).last();
}

/** The link of the favorite of a target in the section, by the target's name as the row shows it. */
export function favoriteLink(page: Page, name: string): Locator {
  return favoritesSection(page).getByRole("link", { name, exact: true });
}

/** The row of the favorite of a target, by its name: its grip, its link and its menu; a drop on it by its halves. */
export function favoriteRow(page: Page, name: string): Locator {
  const link = page.getByRole("link", { name, exact: true });
  return favoritesSection(page).locator("div.relative").filter({ has: link }).last();
}

/** The menu's button of a row or a folder of the section, named by it, shown while the pointer is over its line. */
export async function openFavoriteMenu(page: Page, line: Locator, name: string): Promise<void> {
  await line.hover();
  await favoritesSection(page)
    .getByRole("button", { name: `${name} options`, exact: true })
    .click();
}

/**
 * What the section lists, in its order: each folder by its name and each favorite of a target by its row's name, the
 * favorites an open folder holds after it, each marked "› ".
 */
export async function shownFavorites(page: Page): Promise<string[]> {
  return favoritesSection(page).evaluate((section) =>
    Array.from(section.querySelectorAll("a[href], button[aria-expanded]:not([aria-haspopup])"))
      .slice(1)
      .map((line) => {
        const held = line.closest('[id^="headlessui-disclosure-panel"]') !== null;
        return `${held ? "› " : ""}${line.textContent?.trim() ?? ""}`;
      })
  );
}

/**
 * Drags line, a row or a folder of the section, by its grip onto onto, at where on it (spec 2.4): its top or bottom
 * edge, above or below it; its middle, into a folder, or onto the section's header. dragOnto moves as a hand does; the
 * hand comes to the point from a pixel beside it, so that the page sees the drag over the point before it is let go:
 * WebKit (Playwright's) fires no dragover while the pointer rests, and may report the element left after the one
 * entered, which pragmatic-dnd takes for the drag leaving the window, so a drop at the very point it came to would find
 * no target (as after a drop no target took). Resolves once the drag has ended (dragend).
 */
export async function dragFavorite(
  page: Page,
  line: Locator,
  onto: Locator,
  where: "above" | "below" | "middle"
): Promise<void> {
  const box = await onto.boundingBox();
  if (!box) throw new Error("the line dropped on is not shown");
  const y = { above: 2, below: box.height - 2, middle: box.height / 2 }[where];
  const ended = await page.evaluateHandle(() => {
    const drag = { ended: false };
    document.addEventListener("dragend", () => (drag.ended = true), { once: true, capture: true });
    return drag;
  });
  const approach = () => onto.hover({ position: { x: 61, y } });
  await dragOnto(page, line, line.locator("button.cursor-grab"), onto, { x: 60, y }, approach);
  await expect.poll(async () => (await ended.jsonValue()).ended, { message: "the drag ended" }).toBe(true);
}

/**
 * Drags line onto onto at where (dragFavorite), the answer to the PATCH of the favorite of id held: resolves with its
 * body, read as it leaves the page, once the page shows the same favorites as before it, as nerve has not answered;
 * then lets the answer through, which must change it, and gives the answer's status.
 */
export async function movedHeld(
  page: Page,
  id: string,
  drag: () => Promise<void>
): Promise<{ body: unknown; status: number }> {
  const before = await shownFavorites(page);
  const sent = await sentHeld(page, "PATCH", favoritePath(id), drag);
  expect(await shownFavorites(page), "the favorites while nerve has not answered the move").toEqual(before);
  return { body: sent.body, status: (await sent.release()).status() };
}

/**
 * The star of the target of name within scope (a card, a row, a page): pressed while the target is favored, named by
 * its row as it adds the favorite or removes it, whichever it is now.
 */
export function starOf(scope: Page | Locator, name: string): Locator {
  return scope.getByRole("button", { name: new RegExp(`^(Add ${name} to|Remove ${name} from) favorites$`) });
}

/** Every star within scope, of whatever target. */
export function starsIn(scope: Page | Locator): Locator {
  return scope.getByRole("button", { name: /^(Add .+ to|Remove .+ from) favorites$/ });
}

/** Checks star of the target of name: whether it is pressed, and named as it removes the favorite or adds it. */
export async function expectStar(star: Locator, name: string, pressed: boolean): Promise<void> {
  await expect(star).toHaveAttribute("aria-pressed", String(pressed));
  await expect(star).toHaveAccessibleName(pressed ? `Remove ${name} from favorites` : `Add ${name} to favorites`);
}

/**
 * Presses star by press (its click when left out), the answer to the write held: favoring its target (POST to the
 * favorites of slug) or removing the favorite of id (DELETE); checks that the star is out of use until nerve answers,
 * then lets the answer through. Gives the body sent and nerve's answer: its status, and the favorite made.
 */
export async function pressedHeld(
  page: Page,
  star: Locator,
  write: { slug: string } | { id: string },
  press: () => Promise<void> = () => star.click()
): Promise<{ body: unknown; status: number; favorite?: Favorite }> {
  const [method, path] = "slug" in write ? ["POST", favoritesPath(write.slug)] : ["DELETE", favoritePath(write.id)];
  const sent = await sentHeld(page, method, path, press);
  await expect(star).toBeDisabled();
  const answer = await sent.release();
  const favorite = method === "POST" ? ((await answer.json()) as Favorite) : undefined;
  return { body: sent.body, status: answer.status(), favorite };
}

/** A favorite as favoriteRows reads it, as the page stories compare it: whether it is deleted, not when nor by whom. */
type StoredFavorite = Omit<Awaited<ReturnType<typeof favoriteRows>>[number], "id" | "deleted" | "writer"> & {
  deleted: boolean;
};

/**
 * The favorites of the account of userId in the workspace of workspaceId as stored, the first made first, deleted ones
 * too (favoriteRows): each by its kind, its target, its folder, a folder's name, its sequence, whether it is deleted
 * and whether its moments are its owner's.
 */
export async function storedFavorites(db: Database, userId: string, workspaceId: string): Promise<StoredFavorite[]> {
  const rows = await favoriteRows(db, userId, workspaceId);
  // each row a new object of favoriteRows's: what is left of it once its id, writer and moment are taken out
  return rows.map(({ id: _id, writer: _writer, deleted, ...row }) => Object.assign(row, { deleted: deleted !== null }));
}

/** The row storedFavorites reads of favorite, as nerve answered it (its project the target's), deleted or not. */
export function storedOf(favorite: Favorite, deleted = false): StoredFavorite {
  return {
    type: favorite.entity_type,
    identifier: favorite.entity_id,
    project: favorite.project_id,
    parent: favorite.parent_id,
    name: favorite.entity_type === "folder" ? favorite.name : null,
    sequence: favorite.sequence,
    deleted,
    stamped: true,
  };
}
