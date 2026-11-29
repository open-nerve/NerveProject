/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Favorite } from "../../fixtures/favorites";
import { expectQuietConsole, watchPage } from "../../fixtures/browser";
import { dismissToasts, failedLoads, recordApi, toast } from "../../fixtures/cycle-pages";
import { composingEscape } from "../../fixtures/dialogs";
import {
  dragFavorite,
  favor,
  favoriteLink,
  favoritePath,
  favoriteRow,
  favoritesHeader,
  favoritesPath,
  favoritesReads,
  favoritesSection,
  favoritesToggle,
  favoritesWorld,
  folderField,
  folderRow,
  folderToggle,
  movedHeld,
  newFolderButton,
  openFavoriteMenu,
  shownFavorites,
  starOf,
  storedFavorites,
  storedOf,
} from "../../fixtures/favorite-pages";
import { APP, ARCHIVED, WORKSPACE, valued } from "../../fixtures/mounts";
import { bodiesSentTo, sentHeld, sentTo } from "../../fixtures/settings-pages";
import { expect, test } from "../../fixtures/test";
import { viewCalls } from "../../fixtures/views";
import { settled } from "../../fixtures/workspace-view-pages";
import { anotherBrowser } from "../../fixtures/workspace-pages";
import { login } from "../../fixtures/auth";

// H15's page version, the sidebar's favorites (M7 design 2, 3.8; M7/P7 spec 2.2–2.4, R2, R4–R8, R28): a workspace's
// admin or member reads his favorites there once as a page with the app's sidebar loads, and sees them in a section of
// its own once he has one, closed at first, its state kept in the browser; each favorite named and shown as nerve last
// answered, linked to its target's page, a folder holding favorites of targets. He makes and renames a folder in its
// line, the refusals said under the name, a name taken in any case nerve's to say; removes a favorite from its row's
// menu, and a folder with what it holds; and drags them, one PATCH of what changes, reckoned from the list nerve
// answered last, not shown before nerve answers. A guest reads none and has no section. The API version is
// h15-favorites.spec.ts; the stars are h15-favorite-stars-page.spec.ts's.

test("H15 (page): alice, Acme's admin, with no favorite, has no section, her favorites read once; with hers made through the API, the page reads them once and shows the section closed, then by their sequences, the greatest first, Work holding Triage, each linked to its target's page, Roadmap to the workspace's views; a folder's name blank or too long is said under it and not sent, work, taken as Work, is said under it by nerve, kept and focused, and Later, held until nerve answers, comes first; renamed Done, an input method's Escape cancelling nothing, its name alone sent, and Done again, nothing; Core removed from its row's menu, Work with Triage from its own; Roadmap renamed elsewhere, the page loaded again reads them once, open still, Roadmap as Plans", async ({
  api,
  baseURL,
  browser,
  browserName,
  db,
  signedInPage,
}, testInfo) => {
  const w = await favoritesWorld(api, testInfo);
  const { alice, slug } = w;
  const projects = `/${slug}/projects`;

  // None of hers: the list held once read (Web's card offers its star then), no section.
  const empty = await anotherBrowser(browser, baseURL ?? "", await login(api, alice.email));
  const emptyWatch = await watchPage(empty.page);
  await empty.page.goto(projects);
  await expect(starOf(empty.page.getByRole("article", { name: "Web", exact: true }), "Web")).toBeVisible();
  await expect(favoritesToggle(empty.page)).toHaveCount(0);
  expect(favoritesReads(emptyWatch, slug)).toBe(1);
  expect([emptyWatch.apiFailures, emptyWatch.oldApiRequests, emptyWatch.pageErrors]).toEqual([[], [], []]);
  await expectQuietConsole(empty.page, emptyWatch);
  await empty.close();

  // Hers through the API, placed out of the order they were made in: Work, holding Triage, Web, Sprint, Core, Roadmap.
  const fav = (body: Parameters<typeof favor>[3], sequence?: number) => favor(api, alice.token, slug, body, sequence);
  const work = await fav({ entity_type: "folder", name: "Work" }, 50000);
  const triage = await fav({ entity_type: "view", entity_id: w.triage.id, parent_id: work.id });
  const web = await fav({ entity_type: "project", entity_id: w.web.id }, 30000);
  const sprint = await fav({ entity_type: "cycle", entity_id: w.sprint.id }, 29000);
  const core = await fav({ entity_type: "module", entity_id: w.core.id }, 20000);
  const roadmap = await fav({ entity_type: "view", entity_id: w.roadmap.id }, 10000);

  const page = await signedInPage(alice.tokens);
  const watch = await watchPage(page);
  await page.goto(projects);
  const toggle = favoritesToggle(page);
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(await shownFavorites(page)).toEqual([]);
  expect(favoritesReads(watch, slug)).toBe(1);
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect.poll(() => shownFavorites(page)).toEqual(["Work", "Web", "Sprint", "Core", "Roadmap"]);
  await folderToggle(page, "Work").click();
  await expect(folderToggle(page, "Work")).toHaveAttribute("aria-expanded", "true");
  await expect.poll(() => shownFavorites(page)).toEqual(["Work", "› Triage", "Web", "Sprint", "Core", "Roadmap"]);
  const inWeb = `/${slug}/projects/${w.web.id}`;
  await expect(favoriteLink(page, "Triage")).toHaveAttribute("href", `${inWeb}/views/${w.triage.id}`);
  await expect(favoriteLink(page, "Web")).toHaveAttribute("href", `${inWeb}/issues`);
  await expect(favoriteLink(page, "Sprint")).toHaveAttribute("href", `${inWeb}/cycles/${w.sprint.id}`);
  await expect(favoriteLink(page, "Core")).toHaveAttribute("href", `${inWeb}/modules/${w.core.id}`);
  await expect(favoriteLink(page, "Roadmap")).toHaveAttribute("href", `/${slug}/workspace-views/${w.roadmap.id}`);

  // A folder: its line first, its name focused. Blank, or longer than 255 characters: said under the name, not sent.
  const posted = await bodiesSentTo(page, "POST", favoritesPath(slug));
  await toggle.hover();
  await newFolderButton(page).click();
  const field = folderField(page);
  await expect(field).toBeFocused();
  await field.fill("   ");
  await field.press("Enter");
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(field).toHaveAccessibleDescription("Folder name cannot be empty");
  await field.fill("x".repeat(256));
  await expect(field).not.toHaveAttribute("aria-invalid", "true");
  await field.press("Enter");
  await expect(field).toHaveAccessibleDescription("Folder name can have at most 255 characters");
  // work, Work's in another case: nerve's refusal said under the name, which it keeps, focused.
  await field.fill("work");
  const taken = await sentTo(page, "POST", favoritesPath(slug), () => field.press("Enter"));
  expect([taken.answer.status(), taken.body]).toEqual([409, { entity_type: "folder", name: "work" }]);
  const takenSaid = "A folder of yours in this workspace already has this name, in this case or another.";
  await expect(field).toHaveAccessibleDescription(takenSaid);
  await expect(field).toHaveValue("work");
  await expect(field).toBeFocused();
  expect(posted, "the blank name and the long one sent nothing").toEqual([{ entity_type: "folder", name: "work" }]);
  // Later, its white space trimmed: the line out of use and kept until nerve answers, then gone, Later first.
  await field.fill("  Later  ");
  const making = await sentHeld(page, "POST", favoritesPath(slug), () => field.press("Enter"));
  expect(making.body).toEqual({ entity_type: "folder", name: "Later" });
  await expect(field).toBeDisabled();
  expect(await shownFavorites(page)).toEqual(["Work", "› Triage", "Web", "Sprint", "Core", "Roadmap"]);
  const made = await making.release();
  expect(made.status()).toBe(201);
  const later = (await made.json()) as Favorite;
  await expect(field).toHaveCount(0);
  await expect(toast(page, "Favorite created successfully")).toBeVisible();
  await expect
    .poll(() => shownFavorites(page))
    .toEqual(["Later", "Work", "› Triage", "Web", "Sprint", "Core", "Roadmap"]);
  await dismissToasts(page);

  // Renamed Done from its menu: its name alone sent. Done again: nothing sent, the line closed.
  const patched = await bodiesSentTo(page, "PATCH", favoritePath(later.id));
  await openFavoriteMenu(page, folderRow(page, "Later"), "Later");
  await page.getByRole("menuitem", { name: "Rename folder", exact: true }).click();
  await expect(field).toHaveValue("Later");
  await field.fill("Done");
  // An Escape that ends an input method's composition, in either engine's order, is the method's: the line stays.
  await composingEscape(field);
  await expect(field).toHaveValue("Done");
  await expect(field).toBeFocused();
  const renamed = await sentTo(page, "PATCH", favoritePath(later.id), () => field.press("Enter"));
  expect([renamed.answer.status(), renamed.body]).toEqual([200, { name: "Done" }]);
  await expect(toast(page, "Favorite updated successfully")).toBeVisible();
  await expect(folderToggle(page, "Done")).toBeVisible();
  await dismissToasts(page);
  await openFavoriteMenu(page, folderRow(page, "Done"), "Done");
  await page.getByRole("menuitem", { name: "Rename folder", exact: true }).click();
  await expect(field).toHaveValue("Done");
  await field.press("Enter");
  await expect(field).toHaveCount(0);
  expect(patched, "the same name sent nothing").toEqual([{ name: "Done" }]);

  // Core removed from its row's menu; Work from its own, with Triage, one DELETE.
  await openFavoriteMenu(page, favoriteRow(page, "Core"), "Core");
  const coreGone = await sentTo(page, "DELETE", favoritePath(core.id), () =>
    page.getByRole("menuitem", { name: "Remove from favorites", exact: true }).click()
  );
  expect(coreGone.answer.status()).toBe(204);
  await expect(toast(page, "Favorite removed successfully")).toBeVisible();
  await dismissToasts(page);
  await openFavoriteMenu(page, folderRow(page, "Work"), "Work");
  const workGone = await sentTo(page, "DELETE", favoritePath(work.id), () =>
    page.getByRole("menuitem", { name: "Remove folder and its favorites", exact: true }).click()
  );
  expect(workGone.answer.status()).toBe(204);
  await expect.poll(() => shownFavorites(page)).toEqual(["Done", "Web", "Sprint", "Roadmap"]);
  expect(watch.apiRequests.filter((request) => request.startsWith("DELETE "))).toEqual([
    `DELETE ${favoritePath(core.id)}`,
    `DELETE ${favoritePath(work.id)}`,
  ]);
  expect(await storedFavorites(db, alice.id, w.acme.id)).toEqual([
    storedOf(work, true),
    storedOf(triage, true),
    storedOf(web),
    storedOf(sprint),
    storedOf(core, true),
    storedOf(roadmap),
    storedOf({ ...later, name: "Done" }),
  ]);
  expect([watch.apiFailures, watch.oldApiRequests, watch.pageErrors]).toEqual([
    [`409 POST ${favoritesPath(slug)}`],
    [],
    [],
  ]);
  await expectQuietConsole(page, watch, { errors: failedLoads(browserName, 409) });

  // Roadmap renamed Plans elsewhere. The page loaded again reads her favorites once, the section open still, Roadmap
  // by its name now. (The console is not checked after a reload: M6-M8-09.)
  expect((await viewCalls(api).update(alice.token, w.roadmap.id, { name: "Plans" })).status).toBe(200);
  const reads = favoritesReads(watch, slug);
  await page.reload();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect.poll(() => shownFavorites(page)).toEqual(["Done", "Web", "Sprint", "Plans"]);
  expect(favoritesReads(watch, slug)).toBe(reads + 1);
  expect([watch.apiFailures, watch.oldApiRequests, watch.pageErrors]).toEqual([
    [`409 POST ${favoritesPath(slug)}`],
    [],
    [],
  ]);
});

test("H15 (page): alice drags her favorites by their grips, each move's answer held, the sidebar unchanged until nerve answers: Core below Web sends its sequence alone, midway to Sprint (D40); Sprint onto Work's middle its folder alone; Later, a folder, onto Work's middle and onto Sprint in it sends nothing; Sprint onto the section's header leaves Work, its folder alone, none; Later above Work, first, its sequence alone", async ({
  api,
  db,
  signedInPage,
}, testInfo) => {
  const w = await favoritesWorld(api, testInfo);
  const { alice, slug } = w;
  const fav = (body: Parameters<typeof favor>[3], sequence: number) => favor(api, alice.token, slug, body, sequence);
  const work = await fav({ entity_type: "folder", name: "Work" }, 50000);
  const later = await fav({ entity_type: "folder", name: "Later" }, 40000);
  const web = await fav({ entity_type: "project", entity_id: w.web.id }, 30000);
  const sprint = await fav({ entity_type: "cycle", entity_id: w.sprint.id }, 29000);
  const core = await fav({ entity_type: "module", entity_id: w.core.id }, 20000);

  const page = await signedInPage(alice.tokens);
  const watch = await watchPage(page);
  await page.goto(`/${slug}/projects`);
  await favoritesToggle(page).click();
  await expect.poll(() => shownFavorites(page)).toEqual(["Work", "Later", "Web", "Sprint", "Core"]);

  // Core onto Web's bottom: below it, midway to Sprint, its sequence alone (Plane's 20000 left it after Sprint, D40).
  const d40 = await movedHeld(page, core.id, () =>
    dragFavorite(page, favoriteRow(page, "Core"), favoriteRow(page, "Web"), "below")
  );
  expect(d40).toEqual({ body: { sequence: 29500 }, status: 200 });
  await expect.poll(() => shownFavorites(page)).toEqual(["Work", "Later", "Web", "Core", "Sprint"]);

  // Sprint onto Work's middle: into it, its folder alone, its sequence kept.
  const into = await movedHeld(page, sprint.id, () =>
    dragFavorite(page, favoriteRow(page, "Sprint"), folderRow(page, "Work"), "middle")
  );
  expect(into).toEqual({ body: { parent_id: work.id }, status: 200 });
  await expect.poll(() => shownFavorites(page)).toEqual(["Work", "Later", "Web", "Core"]);
  await folderToggle(page, "Work").click();
  await expect.poll(() => shownFavorites(page)).toEqual(["Work", "› Sprint", "Later", "Web", "Core"]);

  // Later, a folder, goes into no folder: onto Work's middle, and onto Sprint, which Work holds, nothing sent.
  await dragFavorite(page, folderRow(page, "Later"), folderRow(page, "Work"), "middle");
  await dragFavorite(page, folderRow(page, "Later"), favoriteRow(page, "Sprint"), "below");
  expect(await shownFavorites(page)).toEqual(["Work", "› Sprint", "Later", "Web", "Core"]);

  // Sprint onto the section's header: out of Work, its folder alone, none; back at the top by its sequence.
  const out = await movedHeld(page, sprint.id, () =>
    dragFavorite(page, favoriteRow(page, "Sprint"), favoritesHeader(page), "middle")
  );
  expect(out).toEqual({ body: { parent_id: null }, status: 200 });
  await expect.poll(() => shownFavorites(page)).toEqual(["Work", "Later", "Web", "Core", "Sprint"]);

  // Later onto Work's top: above it, the first, a step past it, its sequence alone.
  const first = await movedHeld(page, later.id, () =>
    dragFavorite(page, folderRow(page, "Later"), folderRow(page, "Work"), "above")
  );
  expect(first).toEqual({ body: { sequence: 60000 }, status: 200 });
  await expect.poll(() => shownFavorites(page)).toEqual(["Later", "Work", "Web", "Core", "Sprint"]);
  expect(
    watch.apiRequests.filter((request) => request.startsWith("PATCH ")),
    "each drop's PATCH, none of Later's into a folder"
  ).toEqual([core.id, sprint.id, sprint.id, later.id].map((id) => `PATCH ${favoritePath(id)}`));
  expect(await storedFavorites(db, alice.id, w.acme.id)).toEqual([
    storedOf(work),
    storedOf({ ...later, sequence: 60000 }),
    storedOf(web),
    storedOf(sprint),
    storedOf({ ...core, sequence: 29500 }),
  ]);
  expect([watch.apiFailures, watch.oldApiRequests, watch.pageErrors]).toEqual([[], [], []]);
  await expectQuietConsole(page, watch);
});

test("H15 (page): bob, Acme's member, the same: his favorites read once as the page loads, the section closed until he opens it; his folder Next made, first; Web dragged onto Mine's middle, into it, its folder alone; gus, Acme's guest, reads no favorites as the page loads and has no section", async ({
  api,
  baseURL,
  browser,
  db,
  signedInPage,
}, testInfo) => {
  const w = await favoritesWorld(api, testInfo);
  const { bob, gus, slug } = w;
  const mine = await favor(api, bob.token, slug, { entity_type: "folder", name: "Mine" });
  const web = await favor(api, bob.token, slug, { entity_type: "project", entity_id: w.web.id });

  const page = await signedInPage(bob.tokens);
  const watch = await watchPage(page);
  await page.goto(`/${slug}/projects`);
  await expect(favoritesToggle(page)).toHaveAttribute("aria-expanded", "false");
  expect(favoritesReads(watch, slug)).toBe(1);
  await favoritesToggle(page).click();
  await expect.poll(() => shownFavorites(page)).toEqual(["Web", "Mine"]);
  await favoritesToggle(page).hover();
  await newFolderButton(page).click();
  await folderField(page).fill("Next");
  const made = await sentTo(page, "POST", favoritesPath(slug), () => folderField(page).press("Enter"));
  expect([made.answer.status(), made.body]).toEqual([201, { entity_type: "folder", name: "Next" }]);
  const next = (await made.answer.json()) as Favorite;
  await expect.poll(() => shownFavorites(page)).toEqual(["Next", "Web", "Mine"]);
  const into = await movedHeld(page, web.id, () =>
    dragFavorite(page, favoriteRow(page, "Web"), folderRow(page, "Mine"), "middle")
  );
  expect(into).toEqual({ body: { parent_id: mine.id }, status: 200 });
  await expect.poll(() => shownFavorites(page)).toEqual(["Next", "Mine"]);
  expect(await storedFavorites(db, bob.id, w.acme.id)).toEqual([
    storedOf(mine),
    storedOf({ ...web, parent_id: mine.id }),
    storedOf(next),
  ]);
  expect([watch.apiFailures, watch.oldApiRequests, watch.pageErrors]).toEqual([[], [], []]);
  await expectQuietConsole(page, watch);

  // gus: the page reads what a guest's does, no favorites; no section, his project's card no star.
  const guest = await anotherBrowser(browser, baseURL ?? "", gus.tokens);
  const guestWatch = await watchPage(guest.page);
  const opened = recordApi(guest.page);
  await guest.page.goto(`/${slug}/projects`);
  await expect(guest.page.getByRole("article", { name: "Web", exact: true })).toBeVisible();
  await settled(guest.page, opened);
  expect(opened().requests).toEqual(
    [...APP, ...WORKSPACE, ...ARCHIVED].map((request) => valued(request, { [slug]: "{slug}" })).toSorted()
  );
  await expect(favoritesSection(guest.page)).toHaveCount(0);
  await expect(starOf(guest.page.getByRole("article", { name: "Web", exact: true }), "Web")).toHaveCount(0);
  expect([guestWatch.apiFailures, guestWatch.oldApiRequests, guestWatch.pageErrors]).toEqual([[], [], []]);
  await expectQuietConsole(guest.page, guestWatch);
  await guest.close();
});
