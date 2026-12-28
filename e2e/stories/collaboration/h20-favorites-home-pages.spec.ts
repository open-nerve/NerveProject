/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Locator, Page, TestInfo } from "@playwright/test";

import { expectArrival, moveWithinApp } from "../../fixtures/addresses";
import { createProject, createWorkspace, slugFor } from "../../fixtures/api";
import { anotherTabSignsIn } from "../../fixtures/auth";
import { expectQuietConsole, watchPage } from "../../fixtures/browser";
import { cycleRow, cyclesPath } from "../../fixtures/cycle-pages";
import { hiddenWithin, shownWithin } from "../../fixtures/dialogs";
import {
  expectStar,
  favor,
  favoriteLink,
  favoritePath,
  favoritesPath,
  favoritesSection,
  favoritesToggle,
  favoritesWorld,
  folderField,
  folderToggle,
  newFolderButton,
  shownFavorites,
  starOf,
  storedFavorites,
  storedOf,
} from "../../fixtures/favorite-pages";
import type { Favorite, FavoriteCreate } from "../../fixtures/favorites";
import {
  browsePath,
  failRecentsReads,
  issuesPath,
  recentLink,
  recentLinks,
  recents,
  recentsFilter,
  recentsPath,
  tourTaken,
  visitOf,
} from "../../fixtures/home-pages";
import { noteFocus } from "../../fixtures/intake-create";
import { expectLanded, NARROW, tabTo } from "../../fixtures/intake-focus";
import { createIssue } from "../../fixtures/issues";
import { tabKey, tabStops } from "../../fixtures/keys";
import { retryButton } from "../../fixtures/locators/controls";
import { chooseByKeyboard } from "../../fixtures/menus";
import { layoutButton, modulesPath, moduleRow } from "../../fixtures/module-pages";
import { recordVisit } from "../../fixtures/recent-visits";
import { answerTo, holdAnswer, readsSettled, recordApi, sentHeld } from "../../fixtures/requests";
import { expect, test } from "../../fixtures/test";
import { dismissToasts, toast } from "../../fixtures/toasts";
import { pageMain, viewsPath } from "../../fixtures/view-pages";
import { workspaceViewsPath } from "../../fixtures/workspace-view-pages";
import { switchWorkspace } from "../../fixtures/workspace-pages";

// H20's page version for the favorites and the home (M7 design 2, H20; M7/P7 spec 2.3, 2.5, 2.9, R6, R9, R13; re-98
// m11; v0 design 7.7), by the keyboard and as read aloud: the favorites' one toggle says whether the section is open; its
// new folder shows with the focus; menus named by their rows open by Enter and close by Escape on their buttons; a
// folder opens by Space; a folder's line is cancelled by Escape, but not while nerve has not answered it. Every star is
// reached by Tab, named by its row, pressed while favored, and turned by Enter, the focus on it throughout (aria-disabled,
// e946a832), 800 pixels wide too. The home's Recents: an h3, a filter named by it and chosen by the keyboard, rows named
// by what they show, a failure said as an alert. A favorites' read answered after a move to another workspace, a star's
// write after another tab signed another account in, a Recents' read after another filter was chosen: none shows.

/** A filter of the Recents, as its button shows it. */
type Shown = Parameters<typeof recentsFilter>[1];

/** A toast, any. */
const anyToast = (page: Page) => page.getByLabel("Notifications", { exact: true }).getByRole("dialog");

/** The link within scope, a row or a card, to the page whose address ends with end. */
const linkIn = (scope: Locator, end: string) => scope.locator(`a[href$="${end}"]`).first();

/** Opens the menu of button, which has the focus, by Enter: gives its entries; Escape closes it back on button. */
async function menuByKeyboard(page: Page, button: Locator): Promise<string[]> {
  await expectLanded(button);
  await page.keyboard.press("Enter");
  const items = page.getByRole("menu").getByRole("menuitem");
  await expect(items.first()).toBeVisible();
  const entries = (await items.allTextContents()).map((entry) => entry.trim());
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expectLanded(button);
  return entries;
}

/** Where a story works by the keyboard: its key to the next control (tabKey), its workspace, and its report. */
type Keyboard = { key: string; slug: string; testInfo: TestInfo };

/** The target of a star: its kind, as its favorite names it, and the target itself, its id and its name. */
type Target = [FavoriteCreate["entity_type"], { id: string; name: string }];

/**
 * Reaches the star of target in scope, its row or card, by Tab from the link there whose address ends with end, then
 * presses it by Enter twice (M7/P7 spec 2.5, re-98 m11): the first favors the target, nerve's answer held, the star out
 * of use (aria-disabled) and the focus on it, then pressed and named to remove it, the focus kept; the second removes
 * it, the focus kept. Notes the focus of each engine.
 */
async function starByKeyboard(page: Page, at: Keyboard, scope: Locator, end: string, target: Target): Promise<void> {
  const [{ key, slug, testInfo }, [kind, { id, name }]] = [at, target];
  const star = starOf(scope, name);
  await linkIn(scope, end).focus();
  await tabTo(page, key, star);
  await expectStar(star, name, false);
  const add = await sentHeld(page, "POST", favoritesPath(slug), () => page.keyboard.press("Enter"));
  expect(add.body).toEqual({ entity_type: kind, entity_id: id });
  await expect(star).toHaveAttribute("aria-disabled", "true");
  await expectLanded(star);
  await noteFocus(page, testInfo, `${name}'s star, held`);
  const made = await add.release();
  expect(made.status()).toBe(201);
  await expectStar(star, name, true);
  await expect(star).not.toHaveAttribute("aria-disabled");
  await expectLanded(star);
  await noteFocus(page, testInfo, `${name}'s star, favored`);
  const favorite = (await made.json()) as Favorite;
  const gone = await answerTo(page, "DELETE", favoritePath(favorite.id), () => page.keyboard.press("Enter"));
  expect(gone.status()).toBe(204);
  await expectStar(star, name, false);
  await expectLanded(star);
  await dismissToasts(page);
}

// Alice works her favorites by the keyboard: the section's toggle by Enter and Space, saying whether it is open, its
// new folder shown once the focus is in the section; Tab through the new folder, Work, its menu, Web and its menu;
// Web's and Work's menus, named by them, open by Enter and close by Escape on their buttons; Work opens and closes by
// Space; a folder's line cancelled by Escape sends nothing, the focus back on the new folder; Escape keeps the line of
// Later, out of use and focused, until nerve answers it, the focus then back on the new folder.
test("H20 (page): alice works her favorites by the keyboard", async ({ api, browserName, signedInPage }, testInfo) => {
  const w = await favoritesWorld(api, testInfo);
  const { alice, slug } = w;
  const work = await favor(api, alice.token, slug, { entity_type: "folder", name: "Work" }, 50000);
  await favor(api, alice.token, slug, { entity_type: "view", entity_id: w.triage.id, parent_id: work.id });
  await favor(api, alice.token, slug, { entity_type: "project", entity_id: w.web.id }, 30000);
  const key = tabKey(browserName);
  const page = await signedInPage(alice.tokens);
  const watch = await watchPage(page);
  await page.goto(`/${slug}/projects`);

  // The toggle, named Favorites: Enter opens, Space closes, Enter opens again; the new folder shown with the focus.
  const toggle = favoritesToggle(page);
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(newFolderButton(page)).toHaveCSS("opacity", "0");
  await toggle.focus();
  await expect(newFolderButton(page)).toHaveCSS("opacity", "1");
  await page.keyboard.press("Enter");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Space");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await page.keyboard.press("Enter");
  await expect.poll(() => shownFavorites(page)).toEqual(["Work", "Web"]);
  await expectLanded(toggle);
  const stops = ["Create favorites folder", "Work", "Work options", "Web", "Web options"];
  expect(await tabStops(page, favoritesSection(page), key, stops.length)).toEqual(stops);
  const menu = (name: string) => favoritesSection(page).getByRole("button", { name: `${name} options`, exact: true });
  expect(await menuByKeyboard(page, menu("Web"))).toEqual(["Remove from favorites"]);
  // Work by Space: open, Triage under it; its menu by Tab and Enter; closed by Space again.
  await folderToggle(page, "Work").press("Space");
  await expect(folderToggle(page, "Work")).toHaveAttribute("aria-expanded", "true");
  await expect.poll(() => shownFavorites(page)).toEqual(["Work", "› Triage", "Web"]);
  await tabTo(page, key, menu("Work"), 1);
  expect(await menuByKeyboard(page, menu("Work"))).toEqual(["Rename folder", "Remove folder and its favorites"]);
  await folderToggle(page, "Work").press("Space");
  await expect(folderToggle(page, "Work")).toHaveAttribute("aria-expanded", "false");

  // The new folder by Tab and Enter: its line, its name focused. Escape cancels it, nothing sent, the focus back.
  const field = folderField(page);
  const newFolder = async () => {
    await toggle.focus();
    await tabTo(page, key, newFolderButton(page), 1);
    await page.keyboard.press("Enter");
    await expectLanded(field);
  };
  await newFolder();
  await page.keyboard.press("Escape");
  await expect(field).toHaveCount(0);
  const posted = `POST ${favoritesPath(slug)}`;
  expect(watch.apiRequests, "the line cancelled sent nothing").not.toContain(posted);
  await expectLanded(newFolderButton(page));
  await noteFocus(page, testInfo, "the folder's line cancelled by Escape");
  // Later, held: the line out of use and focused, Escape cancels nothing; once nerve answers, gone, the focus back.
  await newFolder();
  await page.keyboard.type("Later");
  const making = await sentHeld(page, "POST", favoritesPath(slug), () => page.keyboard.press("Enter"));
  expect(making.body).toEqual({ entity_type: "folder", name: "Later" });
  await expect(field).toBeDisabled();
  await expectLanded(field);
  await noteFocus(page, testInfo, "the folder's line, held");
  await page.keyboard.press("Escape");
  expect(await hiddenWithin(field), "the line cancelled by Escape while nerve has not answered").toBe(false);
  await expect(field).toHaveValue("Later");
  expect((await making.release()).status()).toBe(201);
  await expect(field).toHaveCount(0);
  await expectLanded(newFolderButton(page));
  await expect(toast(page, "Favorite created successfully")).toBeVisible();
  await expect.poll(() => shownFavorites(page)).toEqual(["Later", "Work", "Web"]);
  expect(watch.apiRequests.filter((request) => request === posted)).toEqual([posted]);
  expect([watch.apiFailures, watch.oldApiRequests, watch.pageErrors]).toEqual([[], [], []]);
  await expectQuietConsole(page, watch);
});

// Bob reaches by Tab the stars of Web's card, of Sprint's row on Web's cycles, of Core's row and card on its modules,
// of Triage's row on its views and of Roadmap's on the workspace's, each named by its row and pressed while favored;
// Enter favors each, nerve's answer held, the star out of use and the focus on it throughout, then removes it, the
// focus kept; on a screen 800 pixels wide, Triage's star, its row's menu and its favorite's menu in the sidebar are
// the keyboard's still, the last removing it.
test("H20 (page): bob reaches the stars of Web's pages by Tab, and Enter turns them", async ({
  api,
  browserName,
  signedInPage,
}, testInfo) => {
  const w = await favoritesWorld(api, testInfo);
  const { bob, slug, web, sprint, core, triage, roadmap } = w;
  const at = { key: tabKey(browserName), slug, testInfo };
  const page = await signedInPage(bob.tokens);
  const watch = await watchPage(page);
  await page.goto(`/${slug}/projects`);
  const card = page.getByRole("article", { name: "Web", exact: true });
  await starByKeyboard(page, at, card, `/projects/${web.id}/issues`, ["project", web]);
  await moveWithinApp(page, cyclesPath(slug, web.id), cycleRow(page, sprint.id, "Sprint"));
  await starByKeyboard(page, at, cycleRow(page, sprint.id, "Sprint"), `/cycles/${sprint.id}`, ["cycle", sprint]);
  await moveWithinApp(page, modulesPath(slug, web.id), moduleRow(page, core.id, "Core"));
  await starByKeyboard(page, at, moduleRow(page, core.id, "Core"), `/modules/${core.id}`, ["module", core]);
  await layoutButton(page, "Gallery layout").click();
  await expect(layoutButton(page, "Gallery layout")).toHaveAttribute("aria-pressed", "true");
  await starByKeyboard(page, at, moduleRow(page, core.id, "Core"), `/modules/${core.id}`, ["module", core]);
  const main = pageMain(page);
  await moveWithinApp(page, viewsPath(slug, web.id), linkIn(main, `/views/${triage.id}`));
  await starByKeyboard(page, at, main, `/views/${triage.id}`, ["view", triage]);
  await moveWithinApp(page, workspaceViewsPath(slug), linkIn(main, `/workspace-views/${roadmap.id}`));
  await starByKeyboard(page, at, main, `/workspace-views/${roadmap.id}`, ["view", roadmap]);

  // 800 pixels wide, on Web's views: Triage's star by Tab and Enter, then its row's menu by Tab, Enter and Escape.
  await moveWithinApp(page, viewsPath(slug, web.id), linkIn(main, `/views/${triage.id}`));
  await page.setViewportSize(NARROW);
  const star = starOf(main, "Triage");
  await linkIn(main, `/views/${triage.id}`).focus();
  await tabTo(page, at.key, star);
  const made = await answerTo(page, "POST", favoritesPath(slug), () => page.keyboard.press("Enter"));
  expect(made.status()).toBe(201);
  await expectStar(star, "Triage", true);
  await expectLanded(star);
  const rowMenu = main.getByRole("button", { name: "Triage options", exact: true });
  await tabTo(page, at.key, rowMenu, 2);
  expect(await menuByKeyboard(page, rowMenu)).toEqual(["Open in new tab", "Copy link"]);
  // Its favorite in the sidebar, open since: its menu by Tab, its removal chosen by the arrows and Enter.
  await favoriteLink(page, "Triage").focus();
  const sideMenu = favoritesSection(page).getByRole("button", { name: "Triage options", exact: true });
  await tabTo(page, at.key, sideMenu, 1);
  const favorite = (await made.json()) as Favorite;
  const gone = await answerTo(page, "DELETE", favoritePath(favorite.id), () =>
    chooseByKeyboard(page, sideMenu, "Remove from favorites")
  );
  expect(gone.status()).toBe(204);
  await expectStar(star, "Triage", false);
  await expect(favoritesToggle(page)).toHaveCount(0);
  await noteFocus(page, testInfo, "Triage's favorite removed from its menu, 800 wide");
  expect([watch.apiFailures, watch.oldApiRequests, watch.pageErrors]).toEqual([[], [], []]);
  await expectQuietConsole(page, watch);
});

test("H20 (page): alice's favorites in Acme, read as she opened Acme from Beta's home and answered once she came back to Beta, write nothing into Beta's sidebar, Site alone there; back in Acme, Web", async ({
  api,
  signedInPage,
}, testInfo) => {
  const w = await favoritesWorld(api, testInfo);
  const { alice, slug } = w;
  const betaSlug = slugFor(testInfo, "beta");
  const beta = await createWorkspace(api, alice.token, { name: "Beta", slug: betaSlug });
  const site = await createProject(api, alice.token, betaSlug, { name: "Site", identifier: "SITE" });
  await Promise.all([
    favor(api, alice.token, slug, { entity_type: "project", entity_id: w.web.id }),
    favor(api, alice.token, betaSlug, { entity_type: "project", entity_id: site.id }),
    tourTaken(api, alice.token),
  ]);
  const page = await signedInPage(alice.tokens);
  const watch = await watchPage(page);
  const recorded = recordApi(page);
  await page.goto(`/${betaSlug}`);
  await favoritesToggle(page).click();
  await expect.poll(() => shownFavorites(page)).toEqual(["Site"]);
  await readsSettled(recorded);

  // Acme from the workspace menu, its favorites' answer held: no section meanwhile.
  const release = await holdAnswer(page, "GET", favoritesPath(slug));
  const asked = page.waitForRequest((request) => new URL(request.url()).pathname === favoritesPath(slug));
  expect((await switchWorkspace(page, w.acme.id)).answer.status()).toBe(200);
  await expectArrival(page, `/${slug}`);
  await asked;
  await expect(favoritesToggle(page)).toHaveCount(0);
  await readsSettled(recorded, 1);
  // Back in Beta: Site. Acme's answer, late, is Acme's list alone: Beta's sidebar as it was.
  expect((await switchWorkspace(page, beta.id)).answer.status()).toBe(200);
  await expectArrival(page, `/${betaSlug}`);
  await expect.poll(() => shownFavorites(page)).toEqual(["Site"]);
  await readsSettled(recorded, 1);
  expect((await answerTo(page, "GET", favoritesPath(slug), release)).status()).toBe(200);
  expect(await shownWithin(favoriteLink(page, "Web")), "Acme's Web in Beta's sidebar").toBe(false);
  expect(await shownFavorites(page)).toEqual(["Site"]);
  // Acme again: Web.
  expect((await switchWorkspace(page, w.acme.id)).answer.status()).toBe(200);
  await expectArrival(page, `/${slug}`);
  await expect.poll(() => shownFavorites(page)).toEqual(["Web"]);
  expect([watch.apiFailures, watch.oldApiRequests, watch.pageErrors]).toEqual([[], [], []]);
  await expectQuietConsole(page, watch);
});

// Bob favors Sprint by Enter on its star, nerve's answer held; another tab signs nia in, whose page this becomes:
// bob's answer, late, says nothing there and leaves her section, Core in it, closed, Sprint's star hers, not pressed;
// Enter on it favors Sprint for her, said, her section open on it.
test("H20 (page): bob's favorite, answered after a move, leaves the page and the sidebar right", async ({
  api,
  context,
  db,
  signedInPage,
}, testInfo) => {
  const w = await favoritesWorld(api, testInfo);
  const { bob, nia, slug } = w;
  const core = await favor(api, nia.token, slug, { entity_type: "module", entity_id: w.core.id });
  const page = await signedInPage(bob.tokens);
  const watch = await watchPage(page);
  await page.goto(cyclesPath(slug, w.web.id));
  const star = starOf(cycleRow(page, w.sprint.id, "Sprint"), "Sprint");
  await star.focus();
  const held = await sentHeld(page, "POST", favoritesPath(slug), () => page.keyboard.press("Enter"));
  await expect(star).toHaveAttribute("aria-disabled", "true");

  // nia's session: her favorites read, Core, the section closed; the star hers, in use, not pressed.
  const read = await answerTo(page, "GET", favoritesPath(slug), async () => {
    await (await anotherTabSignsIn(context, api, nia.email)).close();
  });
  expect(read.status()).toBe(200);
  await expect(favoritesToggle(page)).toHaveAttribute("aria-expanded", "false");
  await expectStar(star, "Sprint", false);
  await expect(star).not.toHaveAttribute("aria-disabled");
  const made = await held.release();
  expect(made.status()).toBe(201);
  expect(await shownWithin(anyToast(page)), "a toast of bob's favorite on nia's page").toBe(false);
  await expect(favoritesToggle(page)).toHaveAttribute("aria-expanded", "false");
  await expectStar(star, "Sprint", false);
  // Hers: Enter on the star favors Sprint for her, said, her section open on it.
  await star.focus();
  const hers = await answerTo(page, "POST", favoritesPath(slug), () => page.keyboard.press("Enter"));
  expect(hers.status()).toBe(201);
  await expectStar(star, "Sprint", true);
  await expect(toast(page, "Favorite created successfully")).toBeVisible();
  await expect(favoritesToggle(page)).toHaveAttribute("aria-expanded", "true");
  await expect.poll(() => shownFavorites(page)).toEqual(["Sprint", "Core"]);
  expect(await storedFavorites(db, bob.id, w.acme.id)).toEqual([storedOf((await made.json()) as Favorite)]);
  const niaFavorites = [storedOf(core), storedOf((await hers.json()) as Favorite)];
  expect(await storedFavorites(db, nia.id, w.acme.id)).toEqual(niaFavorites);
  expect([watch.apiFailures, watch.oldApiRequests, watch.pageErrors]).toEqual([[], [], []]);
  await expectQuietConsole(page, watch);
});

// Bob's home by the keyboard and as read aloud: Recents titled by an h3, its filter named Recents All; Tab reaches its
// rows, links named by their identifier, name and time; Projects chosen by the keyboard, its read refused, says why as
// an alert, and Retry by Enter reads it; Work items chosen, its read held, then Projects again: Work items' answer,
// late, shows nothing under Projects, and Work items then lists Fix.
test("H20 (page): bob's home by the keyboard and as it is read aloud", async ({
  api,
  browserName,
  signedInPage,
}, testInfo) => {
  const w = await favoritesWorld(api, testInfo);
  const { alice, bob, slug, web } = w;
  const [fix] = await Promise.all([createIssue(api, alice.token, web.id, { name: "Fix" }), tourTaken(api, bob.token)]);
  await recordVisit(api, bob.token, visitOf("issue", fix));
  await recordVisit(api, bob.token, visitOf("project", web));
  const [webLink, fixLink] = [issuesPath(slug, web.id), browsePath(slug, web, fix)];
  const key = tabKey(browserName);
  const page = await signedInPage(bob.tokens);
  const watch = await watchPage(page);
  await page.goto(`/${slug}`);
  await expect.poll(() => recentLinks(page)).toEqual([webLink, fixLink]);
  await expect(recents(page).getByRole("heading", { level: 3, name: "Recents", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2 })).toHaveCount(1);
  const all = recentsFilter(page, "All");
  await all.focus();
  await tabTo(page, key, recentLink(page, webLink), 2);
  await expect(recentLink(page, webLink)).toHaveAccessibleName(/^WEB Web .+ ago$/);
  await tabTo(page, key, recentLink(page, fixLink), 2);
  await expect(recentLink(page, fixLink)).toHaveAccessibleName(new RegExp(`^WEB-${fix.sequence_id} Fix .+ ago$`));

  // Projects by the keyboard, its read refused: why, an alert; Retry by Tab and Enter reads it: refused as before, it
  // says that it was tried and keeps the focus, and Enter again reads it.
  const choose = (shown: Shown, option: Shown) =>
    answerTo(page, "GET", recentsPath(slug), () => chooseByKeyboard(page, recentsFilter(page, shown), option));
  await failRecentsReads(page, slug, 2);
  await all.focus();
  expect((await choose("All", "Projects")).status()).toBe(500);
  await expectLanded(recentsFilter(page, "Projects"));
  await noteFocus(page, testInfo, "the filter's Projects chosen by the keyboard");
  await expect(recents(page).getByRole("alert")).toContainText("Something went wrong. Please try again.");
  const retry = retryButton(recents(page));
  await tabTo(page, key, retry, 2);
  const byEnter = () => answerTo(page, "GET", recentsPath(slug), () => page.keyboard.press("Enter"));
  expect((await byEnter()).status()).toBe(500);
  await expect(recents(page).getByRole("alert")).toContainText("Tried again once.");
  await expect(retry).toBeFocused();
  expect((await byEnter()).status()).toBe(200);
  await expect.poll(() => recentLinks(page)).toEqual([webLink]);
  await expect(recents(page).getByRole("alert")).toHaveCount(0);
  // The focus is on what was read, which a screen reader then reads: the next Tab is its first row.
  await expect(recents(page).locator(":focus")).toContainText("Web");
  await noteFocus(page, testInfo, "what the retry read");
  await tabTo(page, key, recentLink(page, webLink), 1);

  // Work items, its read held: nothing held of it. Projects again, answered; Work items' answer, late, its own alone.
  const projects = recentsFilter(page, "Projects");
  await projects.focus();
  const held = await sentHeld(page, "GET", recentsPath(slug), () => chooseByKeyboard(page, projects, "Work items"));
  await expectLanded(recentsFilter(page, "Work items"));
  expect(await recentLinks(page), "Work items' rows while its read is held").toEqual([]);
  expect((await choose("Work items", "Projects")).status()).toBe(200);
  await expect.poll(() => recentLinks(page)).toEqual([webLink]);
  expect((await held.release()).status()).toBe(200);
  expect(await shownWithin(recentLink(page, fixLink)), "Work items' late answer under Projects").toBe(false);
  expect(await recentLinks(page)).toEqual([webLink]);
  // Work items: Fix, as nerve answered it, read again.
  expect((await choose("Projects", "Work items")).status()).toBe(200);
  await expect.poll(() => recentLinks(page)).toEqual([fixLink]);
  const failed = `500 GET ${recentsPath(slug)}`;
  expect([watch.apiFailures, watch.oldApiRequests, watch.pageErrors]).toEqual([[failed, failed], [], []]);
  const failing = "Failed to load resource: the server responded with a status of 500 (Internal Server Error)";
  await expectQuietConsole(page, watch, { errors: browserName === "firefox" ? [] : [failing, failing] });
});
