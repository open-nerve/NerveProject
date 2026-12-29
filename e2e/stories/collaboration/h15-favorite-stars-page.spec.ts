/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Locator, Page } from "@playwright/test";

import { expectArrival } from "../../fixtures/addresses";
import { addProjectMembers, archiveProject, createProject } from "../../fixtures/api";
import { expectQuietConsole, watchPage } from "../../fixtures/browser";
import { cycleRow, cyclePath, cyclesPath } from "../../fixtures/cycle-pages";
import {
  expectStar,
  favor,
  favoritePath,
  favoritesPath,
  favoritesReads,
  favoritesToggle,
  favoritesWorld,
  pressedHeld,
  shownFavorites,
  starOf,
  starsIn,
  storedFavorites,
  storedOf,
} from "../../fixtures/favorite-pages";
import type { Favorite } from "../../fixtures/favorites";
import { mainSidebar } from "../../fixtures/locators/workspace-menu";
import { layoutButton, modulePath, moduleRow, openModulesList } from "../../fixtures/module-pages";
import { anotherBrowser } from "../../fixtures/people";
import { openCommands, selectCommand } from "../../fixtures/power-k";
import { answerTo } from "../../fixtures/requests";
import { expect, test } from "../../fixtures/test";
import { dismissToasts, toast } from "../../fixtures/toasts";
import { pageMain, viewsPath } from "../../fixtures/view-pages";
import { workspaceViewsPath } from "../../fixtures/workspace-view-pages";

// H15's page version, the stars (M7 design 2, 3.8; M7/P7 spec 2.5, R9, R10): a target's star, on a project's card,
// a cycle's row, a module's row and card and a view's row of either list, to a workspace's admins and members once
// their favorites there are held, of a target not archived, a project's of a project they are members of; named by
// its row and pressed while the target is favored; out of use until nerve answers; it sends the target's kind and id
// alone, and the section opens on the favorite made. A favorite another session made already is answered as it is,
// listed once. A cycle's and a module's page favor it from the palette and by Shift+F. A guest of the project who is
// the workspace's member has them; the workspace's guest none, nor the command. The sidebar is
// h15-favorites-sidebar-page.spec.ts's.

const [added, removed] = ["Favorite created successfully", "Favorite removed successfully"];

/** A card of the workspace's projects page, by its project's name. */
function card(page: Page, name: string): Locator {
  return page.getByRole("article", { name, exact: true });
}

/** Goes to the workspace's views list on page from the sidebar's Views (its default view's page) and its crumb. */
async function workspaceViews(page: Page, slug: string): Promise<void> {
  const all = `${workspaceViewsPath(slug)}/all-issues`;
  await mainSidebar(page)
    .getByRole("link", { name: "Views", exact: true })
    .and(page.locator(`a[href="${all}"]`))
    .click();
  await expectArrival(page, all);
  // the address is this page's before the page is there: the crumb of the one that leaves, a project's, has the same name
  await pageMain(page)
    .getByRole("link", { name: "Views", exact: true })
    .and(page.locator(`a[href="${workspaceViewsPath(slug)}"]`))
    .click();
  await expectArrival(page, workspaceViewsPath(slug));
}

/** Presses Shift+F on page, the focus outside any field, and resolves with nerve's answer to the write it sends. */
async function shiftF(page: Page, method: "POST" | "DELETE", path: string): Promise<number> {
  return (await answerTo(page, method, path, () => page.keyboard.press("Shift+F"))).status();
}

/**
 * The palette's options on page, opened once the page shows its heading named shown, each by its title; with favorite,
 * its command, offered and selected. The page's own commands are the palette's only once its page is drawn: opened
 * after the address changed but before that, it lists the others alone, and the page's come in above them, the
 * selection going to the first of them (KeepSelectionAtStart). The page lists the favorite's command first.
 */
async function paletteOffers(page: Page, shown: string, favorite?: RegExp): Promise<string[]> {
  await expect(page.getByRole("heading", { name: shown, exact: true })).toBeVisible();
  await openCommands(page);
  await expect(page.getByRole("option", { name: /^Copy URL/ })).toBeVisible();
  if (favorite) await expect(page.getByRole("option", { name: favorite })).toHaveAttribute("aria-selected", "true");
  return (await page.getByRole("option").allTextContents()).filter((title) => /favorites|Copy URL/.test(title));
}

// Bob, Acme's member, with no favorite, has no section; Web's card, his project's, offers its star, Open's, public but
// not his, none; pressed by Enter, held, the star is out of use, keeps the focus, and turns pressed once nerve made
// it, its kind and id alone sent, the section open on Web; pressed again, held, it removes it, and the section goes;
// Old, his but archived, has no star among the archived projects.
test("H15 (page): bob stars Web's card, and his sidebar has a section of favorites", async ({
  api,
  db,
  signedInPage,
}, testInfo) => {
  const w = await favoritesWorld(api, testInfo);
  const { alice, bob, slug } = w;
  await createProject(api, alice.token, slug, { name: "Open", identifier: "OPN", network: 2 });
  const old = await createProject(api, alice.token, slug, { name: "Old", identifier: "OLD" });
  await addProjectMembers(api, alice.token, old.id, [{ member_id: bob.id, role: 15 }]);
  await archiveProject(api, alice.token, old.id);

  const page = await signedInPage(bob.tokens);
  const watch = await watchPage(page);
  await page.goto(`/${slug}/projects`);
  const star = starOf(card(page, "Web"), "Web");
  await expectStar(star, "Web", false);
  await expect(card(page, "Open").getByRole("button", { name: "Join", exact: true })).toBeVisible();
  await expect(starsIn(card(page, "Open"))).toHaveCount(0);
  await expect(favoritesToggle(page)).toHaveCount(0);
  expect(favoritesReads(watch, slug)).toBe(1);

  // By the keyboard: Enter on the star, held; it keeps the focus as it turns.
  await star.focus();
  const add = await pressedHeld(page, star, { slug }, () => page.keyboard.press("Enter"));
  expect([add.status, add.body]).toEqual([201, { entity_type: "project", entity_id: w.web.id }]);
  await expectStar(star, "Web", true);
  await expect(star).toBeEnabled();
  await expect(star, "the star keeps the focus after Enter (spec 2.5, re-98 m11)").toBeFocused();
  await expect(toast(page, added)).toBeVisible();
  await expect(favoritesToggle(page)).toHaveAttribute("aria-expanded", "true");
  await expect.poll(() => shownFavorites(page)).toEqual(["Web"]);
  await dismissToasts(page);
  const favorite = add.favorite as Favorite;
  // Pressed again, held: removed, the section gone with its last favorite.
  const remove = await pressedHeld(page, star, { id: favorite.id });
  expect([remove.status, remove.body]).toEqual([204, null]);
  await expectStar(star, "Web", false);
  await expect(toast(page, removed)).toBeVisible();
  await expect(favoritesToggle(page)).toHaveCount(0);
  expect(await storedFavorites(db, bob.id, w.acme.id)).toEqual([storedOf(favorite, true)]);

  // The archived projects, from the sidebar: Old's card, no star.
  await mainSidebar(page).getByRole("link", { name: "Archives", exact: true }).click();
  await expect(card(page, "Old")).toBeVisible();
  await expect(starsIn(page.getByRole("main"))).toHaveCount(0);
  expect([watch.apiFailures, watch.oldApiRequests, watch.pageErrors]).toEqual([[], [], []]);
  await expectQuietConsole(page, watch);
});

// Bob stars Sprint's row on Web's cycles list, held, its kind and id alone sent; on Sprint's page the palette offers
// its removal first, and Shift+F removes it; Core's row on the modules list, then its card, each pressed as the other
// leaves it; on Core's page the palette's Add to favorites favors it, and Shift+F removes it.
test("H15 (page): bob stars a cycle and a module on their lists, sent held", async ({
  api,
  db,
  signedInPage,
}, testInfo) => {
  const w = await favoritesWorld(api, testInfo);
  const { bob, slug } = w;
  const page = await signedInPage(bob.tokens);
  const watch = await watchPage(page);
  await page.goto(cyclesPath(slug, w.web.id));

  // Sprint's row: held, out of use; pressed once nerve made it, the section open on it.
  const sprintStar = starOf(cycleRow(page, w.sprint.id, "Sprint"), "Sprint");
  await expectStar(sprintStar, "Sprint", false);
  const sprint = await pressedHeld(page, sprintStar, { slug });
  expect([sprint.status, sprint.body]).toEqual([201, { entity_type: "cycle", entity_id: w.sprint.id }]);
  await expectStar(sprintStar, "Sprint", true);
  await expect.poll(() => shownFavorites(page)).toEqual(["Sprint"]);
  await dismissToasts(page);
  // Sprint's page, by its name: the palette offers the favorite's removal, before the copy; Shift+F removes it.
  await pageMain(page)
    .locator(`a[href="${cyclePath(slug, w.web.id, w.sprint.id)}"]`)
    .getByText("Sprint")
    .click();
  await expectArrival(page, cyclePath(slug, w.web.id, w.sprint.id));
  expect(await paletteOffers(page, "Sprint", /^Remove from favorites/)).toEqual([
    expect.stringMatching(/^Remove from favorites/),
    expect.stringMatching(/^Copy URL/),
  ]);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("combobox")).toHaveCount(0);
  const sprintFavorite = sprint.favorite as Favorite;
  expect(await shiftF(page, "DELETE", favoritePath(sprintFavorite.id))).toBe(204);
  await expect(toast(page, removed)).toBeVisible();
  await expect(favoritesToggle(page)).toHaveCount(0);
  await dismissToasts(page);

  // Core's row, then its card: each the other's state.
  await openModulesList(page, slug, w.web.id);
  const coreStar = starOf(moduleRow(page, w.core.id, "Core"), "Core");
  const core = await pressedHeld(page, coreStar, { slug });
  expect([core.status, core.body]).toEqual([201, { entity_type: "module", entity_id: w.core.id }]);
  await expectStar(coreStar, "Core", true);
  await dismissToasts(page);
  await layoutButton(page, "Gallery layout").click();
  await expect(layoutButton(page, "Gallery layout")).toHaveAttribute("aria-pressed", "true");
  const coreFavorite = core.favorite as Favorite;
  const cardStar = starOf(moduleRow(page, w.core.id, "Core"), "Core");
  await expectStar(cardStar, "Core", true);
  const unstarred = await pressedHeld(page, cardStar, { id: coreFavorite.id });
  expect(unstarred.status).toBe(204);
  await expectStar(cardStar, "Core", false);
  await dismissToasts(page);
  // Core's page: the palette's command favors it; Shift+F removes it.
  await pageMain(page)
    .locator(`a[href="${modulePath(slug, w.web.id, w.core.id)}"]`)
    .getByText("Core")
    .click();
  await expectArrival(page, modulePath(slug, w.web.id, w.core.id));
  expect(await paletteOffers(page, "Core", /^Add to favorites/)).toEqual([
    expect.stringMatching(/^Add to favorites/),
    expect.stringMatching(/^Copy URL/),
  ]);
  const made = await answerTo(page, "POST", favoritesPath(slug), () => selectCommand(page, /^Add to favorites/));
  expect(made.status()).toBe(201);
  const moduleFavorite = (await made.json()) as Favorite;
  await expect(toast(page, added)).toBeVisible();
  await expect.poll(() => shownFavorites(page)).toEqual(["Core"]);
  await dismissToasts(page);
  expect(await shiftF(page, "DELETE", favoritePath(moduleFavorite.id))).toBe(204);
  await expect(favoritesToggle(page)).toHaveCount(0);
  expect(await storedFavorites(db, bob.id, w.acme.id)).toEqual([
    storedOf(sprintFavorite, true),
    storedOf(coreFavorite, true),
    storedOf(moduleFavorite, true),
  ]);
  expect([watch.apiFailures, watch.oldApiRequests, watch.pageErrors]).toEqual([[], [], []]);
  await expectQuietConsole(page, watch);
});

// Bob stars Triage's row on Web's views list, its kind and id alone sent; on the workspace's views list the four
// default views have no star and Roadmap's row has; Roadmap favored meanwhile in another session, its star still says
// Add, and pressed, nerve answers the favorite he has, listed once.
test("H15 (page): bob stars a project's view on Web's views list and on its page", async ({
  api,
  db,
  signedInPage,
}, testInfo) => {
  const w = await favoritesWorld(api, testInfo);
  const { bob, slug } = w;
  const page = await signedInPage(bob.tokens);
  const watch = await watchPage(page);
  await page.goto(viewsPath(slug, w.web.id));
  const triageStar = starOf(pageMain(page), "Triage");
  const triage = await pressedHeld(page, triageStar, { slug });
  expect([triage.status, triage.body]).toEqual([201, { entity_type: "view", entity_id: w.triage.id }]);
  await expectStar(triageStar, "Triage", true);
  await expect.poll(() => shownFavorites(page)).toEqual(["Triage"]);
  await dismissToasts(page);

  // The workspace's views, from the sidebar and the crumb: Roadmap's row alone has a star.
  await workspaceViews(page, slug);
  const roadmapStar = starOf(pageMain(page), "Roadmap");
  await expectStar(roadmapStar, "Roadmap", false);
  await expect(pageMain(page).getByRole("link", { name: "Subscribed", exact: true })).toBeVisible();
  await expect(starsIn(pageMain(page))).toHaveCount(1);
  // Another session of his favors Roadmap: pressed, the page sends the target's kind and id, nerve answers his.
  const elsewhere = await favor(api, bob.token, slug, { entity_type: "view", entity_id: w.roadmap.id });
  const again = await pressedHeld(page, roadmapStar, { slug });
  expect([again.status, again.body]).toEqual([200, { entity_type: "view", entity_id: w.roadmap.id }]);
  expect(again.favorite?.id).toBe(elsewhere.id);
  await expectStar(roadmapStar, "Roadmap", true);
  await expect.poll(() => shownFavorites(page)).toEqual(["Roadmap", "Triage"]);
  expect(await storedFavorites(db, bob.id, w.acme.id)).toEqual([
    storedOf(triage.favorite as Favorite),
    storedOf(elsewhere),
  ]);
  expect([watch.apiFailures, watch.oldApiRequests, watch.pageErrors]).toEqual([[], [], []]);
  await expectQuietConsole(page, watch);
});

// Nia, Acme's member and Web's guest, has Sprint's and Core's stars and favors Sprint; gus, Acme's guest and Web's,
// has no star on Web's cycles, modules or views, nor the palette's command on Sprint's page, and Shift+F there sends
// nothing.
test("H15 (page): nia, Acme's member and Web's guest, favors Web's cycle", async ({
  api,
  baseURL,
  browser,
  db,
  signedInPage,
}, testInfo) => {
  const w = await favoritesWorld(api, testInfo);
  const { nia, gus, slug } = w;
  const page = await signedInPage(nia.tokens);
  const watch = await watchPage(page);
  await page.goto(cyclesPath(slug, w.web.id));
  const sprintStar = starOf(cycleRow(page, w.sprint.id, "Sprint"), "Sprint");
  const sprint = await pressedHeld(page, sprintStar, { slug });
  expect([sprint.status, sprint.body]).toEqual([201, { entity_type: "cycle", entity_id: w.sprint.id }]);
  await expectStar(sprintStar, "Sprint", true);
  await expect.poll(() => shownFavorites(page)).toEqual(["Sprint"]);
  expect(await storedFavorites(db, nia.id, w.acme.id)).toEqual([storedOf(sprint.favorite as Favorite)]);
  expect([watch.apiFailures, watch.oldApiRequests, watch.pageErrors]).toEqual([[], [], []]);
  await expectQuietConsole(page, watch);

  // gus: Web's cycles, Sprint's row there, no star; Sprint's page, no command, and Shift+F sends nothing; the
  // workspace's views, the four default ones alone, no star.
  const guest = await anotherBrowser(browser, baseURL ?? "", gus.tokens);
  const guestWatch = await watchPage(guest.page);
  await guest.page.goto(cyclesPath(slug, w.web.id));
  await expect(cycleRow(guest.page, w.sprint.id, "Sprint")).toBeVisible();
  await expect(starsIn(guest.page)).toHaveCount(0);
  await pageMain(guest.page)
    .locator(`a[href="${cyclePath(slug, w.web.id, w.sprint.id)}"]`)
    .getByText("Sprint")
    .click();
  await expectArrival(guest.page, cyclePath(slug, w.web.id, w.sprint.id));
  expect(await paletteOffers(guest.page, "Sprint")).toEqual([expect.stringMatching(/^Copy URL/)]);
  await guest.page.keyboard.press("Escape");
  await expect(guest.page.getByRole("combobox")).toHaveCount(0);
  await guest.page.keyboard.press("Shift+F");
  await workspaceViews(guest.page, slug);
  await expect(pageMain(guest.page).getByRole("link", { name: "Subscribed", exact: true })).toBeVisible();
  await expect(starsIn(guest.page)).toHaveCount(0);
  expect(guestWatch.apiRequests.filter((request) => request.includes("favorites"))).toEqual([]);
  expect([guestWatch.apiFailures, guestWatch.oldApiRequests, guestWatch.pageErrors]).toEqual([[], [], []]);
  await expectQuietConsole(guest.page, guestWatch);
  await guest.close();
});
