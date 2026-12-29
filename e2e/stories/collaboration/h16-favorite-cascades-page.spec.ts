/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Locator, Page } from "@playwright/test";

import { expectArrival, moveWithinApp } from "../../fixtures/addresses";
import { changeProject, createProject, projectMemberWrites, projectMembershipOf, type Api } from "../../fixtures/api";
import { expectQuietConsole, watchPage } from "../../fixtures/browser";
import { archivedCyclesPath, cyclesPath, sectionToggle } from "../../fixtures/cycle-pages";
import { createCycle } from "../../fixtures/cycles";
import {
  favor,
  favoritesPath,
  favoritesReads,
  favoritesToggle,
  favoritesWorld,
  shownFavorites,
  storedFavorites,
  storedOf,
} from "../../fixtures/favorite-pages";
import type { Favorite, FavoriteCreate } from "../../fixtures/favorites";
import { deleteButton } from "../../fixtures/locators/controls";
import { titleField } from "../../fixtures/locators/issue-dialog";
import { mainSidebar } from "../../fixtures/locators/workspace-menu";
import { createModule } from "../../fixtures/modules";
import { modulesPath } from "../../fixtures/module-pages";
import { anotherBrowser } from "../../fixtures/people";
import { answerTo, holdAnswer, readsSettled, recordApi, sentTo } from "../../fixtures/requests";
import { expect, test } from "../../fixtures/test";
import { dismissToasts } from "../../fixtures/toasts";
import { listedViews, pageMain, viewsPath } from "../../fixtures/view-pages";
import { workspaceViewsPath } from "../../fixtures/workspace-view-pages";

// H16's page version, favorites following their targets (M7 design 2, 3.8; M7/P7 spec 2.7, R12, R7): a cycle or a
// module deleted or archived, a view of either kind deleted, a project archived, deleted or left in this tab take the
// caller's favorites of them (of a project, of everything in it) out of his sidebar as soon as nerve confirms, with no
// read of his favorites; a cycle, a module or a view renamed in this tab shows its new name there at once, even when
// his favorites were read after the target's list (re-98 I1). A target restored brings none back, here or for nerve.
// Another account's favorites of the same targets go too, and his page shows it at its next read, as it shows a
// removal from the project. The API version is h16-favorite-cascades.spec.ts. The window is taller than the devices'
// 720 pixels, so that neither the app's sidebar, its favorites open, nor a project's settings overflow: Firefox reports
// a dialog opening over a scroll area that overflows by some heights (favorites or projects alike, settings with no
// favorite too) as a scroll-linked positioning effect, a console warning (t11-probe-*-firefox*).
test.use({ viewport: { width: 1280, height: 1080 } });

/** The menu's button of the row of name on page's own list, a cycle's, a module's or a view's: not its favorite's. */
function rowMenu(page: Page, name: string): Locator {
  return pageMain(page).getByRole("button", { name: `${name} options`, exact: true });
}

/** Chooses entry from the menu of the row of name on page's own list. */
async function chooseOnRow(page: Page, name: string, entry: string): Promise<void> {
  await rowMenu(page, name).click();
  await page.getByRole("menu").getByRole("menuitem", { name: entry, exact: true }).click();
}

/** Confirms by button the dialog of title page shows, which sends request ("<method> <path>"): nerve answers status. */
async function confirmed(page: Page, title: string, button: string, request: string, status: number): Promise<void> {
  const [method = "", path = ""] = request.split(" ");
  const dialog = page.getByRole("dialog", { name: title, exact: true });
  const answer = await answerTo(page, method, path, () =>
    dialog.getByRole("button", { name: button, exact: true }).click()
  );
  expect(answer.status(), request).toBe(status);
  await expect(dialog).toHaveCount(0);
}

/** Renames the row of name on page's own list to to by its Edit, whose dialog and button are title: its name alone. */
async function renamed(page: Page, name: string, title: string, to: string, path: string): Promise<void> {
  await chooseOnRow(page, name, "Edit");
  const dialog = page.getByRole("dialog", { name: title, exact: true });
  await titleField(dialog).fill(to);
  const sent = await sentTo(page, "PATCH", path, () =>
    dialog.getByRole("button", { name: title, exact: true }).click()
  );
  expect([sent.answer.status(), sent.body]).toEqual([200, { name: to }]);
  await expect(dialog).toHaveCount(0);
}

/** Picks entry from the quick actions of project's row in the main sidebar, shown while the pointer is on it. */
async function projectAction(page: Page, project: { id: string; name: string }, entry: string): Promise<void> {
  const row = mainSidebar(page).locator(`[id="sidebar-${project.id}-JOINED"]`);
  await row.getByRole("link", { name: project.name, exact: true }).hover();
  await row.getByRole("button", { name: `${project.name} quick actions`, exact: true }).click();
  await page.getByRole("menuitem", { name: entry, exact: true }).click();
}

/** Opens the settings of project from its card's right-click menu on the workspace's projects, which page shows. */
async function cardSettings(page: Page, project: { id: string; name: string }): Promise<void> {
  await page.getByRole("article", { name: project.name, exact: true }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Settings", exact: true }).click();
  await expectArrival(page, new RegExp(`/settings/projects/${project.id}$`));
}

/** The caller of token's favorites of bodies' targets, made in order through the API: the last made shown first. */
async function favorAll(api: Api, token: string, slug: string, bodies: FavoriteCreate[]): Promise<Favorite[]> {
  const made: Favorite[] = [];
  for (const body of bodies) made.push(await favor(api, token, slug, body));
  return made;
}

test("H16 (page): alice's archiving and deleting of cycles and modules take their favorites off her sidebar", async ({
  api,
  baseURL,
  browser,
  db,
  signedInPage,
}, testInfo) => {
  const w = await favoritesWorld(api, testInfo);
  const { alice, bob, slug, web } = w;
  const [ended, done] = await Promise.all([
    createCycle(api, alice.token, web.id, { name: "Ended", start_date: "2025-01-01", end_date: "2025-01-14" }),
    createModule(api, alice.token, web.id, { name: "Done", status: "completed" }),
  ]);
  const targets: FavoriteCreate[] = [
    { entity_type: "project", entity_id: web.id },
    { entity_type: "module", entity_id: done.id },
    { entity_type: "module", entity_id: w.core.id },
    { entity_type: "cycle", entity_id: ended.id },
    { entity_type: "cycle", entity_id: w.sprint.id },
  ];
  const [hers, his] = await Promise.all([
    favorAll(api, alice.token, slug, targets),
    favorAll(api, bob.token, slug, targets),
  ]);
  const all = ["Sprint", "Ended", "Core", "Done", "Web"];

  const { other, otherWatch, page, watch } =
    await test.step("bob's page, open before alice changes anything", async () => {
      const other = await anotherBrowser(browser, baseURL ?? "", bob.tokens);
      const otherWatch = await watchPage(other.page);
      await other.page.goto(`/${slug}/projects`);
      await favoritesToggle(other.page).click();
      await expect.poll(() => shownFavorites(other.page)).toEqual(all);
      const page = await signedInPage(alice.tokens);
      const watch = await watchPage(page);
      await page.goto(cyclesPath(slug, web.id));
      await favoritesToggle(page).click();
      await expect.poll(() => shownFavorites(page)).toEqual(all);
      return { other, otherWatch, page, watch };
    });

  await test.step("Ended, completed, archived from its row's menu; Sprint deleted: each favorite gone as nerve confirms", async () => {
    await sectionToggle(page, "Completed cycle").click();
    await chooseOnRow(page, "Ended", "Archive");
    await confirmed(page, "Archive cycle Ended", "Archive", `POST /api/v0/cycles/${ended.id}/archive`, 200);
    await expect.poll(() => shownFavorites(page)).toEqual(["Sprint", "Core", "Done", "Web"]);
    await chooseOnRow(page, "Sprint", "Delete");
    await confirmed(page, "Delete cycle", "Delete", `DELETE /api/v0/cycles/${w.sprint.id}`, 204);
    await expect.poll(() => shownFavorites(page)).toEqual(["Core", "Done", "Web"]);
  });

  await test.step("Web's modules: Done, completed, archived; Core deleted", async () => {
    await moveWithinApp(page, modulesPath(slug, web.id), rowMenu(page, "Done"));
    await chooseOnRow(page, "Done", "Archive");
    await confirmed(page, "Archive module Done", "Archive", `POST /api/v0/modules/${done.id}/archive`, 200);
    await expect.poll(() => shownFavorites(page)).toEqual(["Core", "Web"]);
    await chooseOnRow(page, "Core", "Delete");
    await confirmed(page, "Delete module", "Delete", `DELETE /api/v0/modules/${w.core.id}`, 204);
    await expect.poll(() => shownFavorites(page)).toEqual(["Web"]);
  });

  await test.step("Ended restored from Web's archive of cycles: its favorite stays gone", async () => {
    // Her favorites were read once, as she came.
    await moveWithinApp(page, archivedCyclesPath(slug, web.id), rowMenu(page, "Ended"));
    await rowMenu(page, "Ended").click();
    const restored = await answerTo(page, "POST", `/api/v0/cycles/${ended.id}/unarchive`, () =>
      page.getByRole("menuitem", { name: "Restore", exact: true }).click()
    );
    expect(restored.status()).toBe(200);
    await expect(rowMenu(page, "Ended"), "Ended gone from the archive").toHaveCount(0);
    expect(await shownFavorites(page)).toEqual(["Web"]);
    expect(favoritesReads(watch, slug), "her favorites read as the page loaded, and not since").toBe(1);
    expect(await storedFavorites(db, alice.id, w.acme.id)).toEqual(hers.map((f, n) => storedOf(f, n > 0)));
    expect(await storedFavorites(db, bob.id, w.acme.id)).toEqual(his.map((f, n) => storedOf(f, n > 0)));
    expect([watch.apiFailures, watch.oldApiRequests, watch.pageErrors]).toEqual([[], [], []]);
    await expectQuietConsole(page, watch);
  });
  await test.step("Loaded again (its console not checked after, M6-M8-09): nerve's list has none of them back either", async () => {
    await page.reload();
    await expect.poll(() => shownFavorites(page)).toEqual(["Web"]);
    expect(favoritesReads(watch, slug)).toBe(2);
  });

  await test.step("bob's page has read nothing since: it lists them all until he loads it again, then Web alone", async () => {
    expect(await shownFavorites(other.page)).toEqual(all);
    expect(favoritesReads(otherWatch, slug)).toBe(1);
    expect([otherWatch.apiFailures, otherWatch.oldApiRequests, otherWatch.pageErrors]).toEqual([[], [], []]);
    await expectQuietConsole(other.page, otherWatch);
    await other.page.reload();
    await expect.poll(() => shownFavorites(other.page)).toEqual(["Web"]);
    await other.close();
  });
});

test("H16 (page): renaming a favored cycle, module or view renames its favorite, and deleting it removes it", async ({
  api,
  db,
  signedInPage,
}, testInfo) => {
  const w = await favoritesWorld(api, testInfo);
  const { alice, bob, slug, web } = w;
  const views: FavoriteCreate[] = [
    { entity_type: "view", entity_id: w.triage.id },
    { entity_type: "view", entity_id: w.roadmap.id },
  ];
  const targets: FavoriteCreate[] = [
    { entity_type: "cycle", entity_id: w.sprint.id },
    { entity_type: "module", entity_id: w.core.id },
    ...views,
  ];
  const [hers, his] = await Promise.all([
    favorAll(api, alice.token, slug, targets),
    favorAll(api, bob.token, slug, views),
  ]);

  const { page, watch, recorded } = await test.step("Her page's clock, flowing as the real one", async () => {
    // Lets the story pass SWR's 2-second deduplication window at once.
    const page = await signedInPage(alice.tokens);
    await page.clock.install();
    const watch = await watchPage(page);
    const recorded = recordApi(page);
    await page.goto(cyclesPath(slug, web.id));
    await favoritesToggle(page).click();
    await expect.poll(() => shownFavorites(page)).toEqual(["Roadmap", "Triage", "Core", "Sprint"]);
    return { page, watch, recorded };
  });
  await test.step("Web's cycles, modules and views listed, and the workspace's views", async () => {
    // Each page's code loaded before any route is (WebKit's preloads), each list read before her favorites are
    // read again.
    await expect(rowMenu(page, "Sprint")).toBeVisible();
    await moveWithinApp(page, modulesPath(slug, web.id), rowMenu(page, "Core"));
    await moveWithinApp(page, viewsPath(slug, web.id), () => expect.poll(() => listedViews(page)).toEqual(["Triage"]));
    await moveWithinApp(page, workspaceViewsPath(slug), rowMenu(page, "Roadmap"));
  });
  const reads =
    await test.step("Past the window, the notifications (which have no app sidebar), and Back", async () => {
      // The sidebar reads her favorites anew.
      await readsSettled(recorded);
      await page.clock.fastForward(3_000);
      await moveWithinApp(page, `/${slug}/notifications`, () => expect(favoritesToggle(page)).toHaveCount(0));
      const reread = await answerTo(page, "GET", favoritesPath(slug), async () => void (await page.goBack()));
      expect(reread.status()).toBe(200);
      await expect(rowMenu(page, "Roadmap")).toBeVisible();
      await readsSettled(recorded);

      return favoritesReads(watch, slug);
    });

  const releases =
    await test.step("Web's lists' own reads again held: each renamed target's copy is older than her favorites' list", async () => {
      const releases = await Promise.all(
        ["cycles", "modules", "views"].map((list) => holdAnswer(page, "GET", `/api/v0/projects/${web.id}/${list}`))
      );
      await moveWithinApp(page, cyclesPath(slug, web.id), rowMenu(page, "Sprint"));
      await renamed(page, "Sprint", "Update cycle", "Sprint one", `/api/v0/cycles/${w.sprint.id}`);
      await expect.poll(() => shownFavorites(page)).toEqual(["Roadmap", "Triage", "Core", "Sprint one"]);
      await moveWithinApp(page, modulesPath(slug, web.id), rowMenu(page, "Core"));
      await renamed(page, "Core", "Update Module", "Core API", `/api/v0/modules/${w.core.id}`);
      await expect.poll(() => shownFavorites(page)).toEqual(["Roadmap", "Triage", "Core API", "Sprint one"]);
      await moveWithinApp(page, viewsPath(slug, web.id), rowMenu(page, "Triage"));
      await renamed(page, "Triage", "Update View", "Inbox", `/api/v0/views/${w.triage.id}`);
      await expect.poll(() => shownFavorites(page)).toEqual(["Roadmap", "Inbox", "Core API", "Sprint one"]);
      return releases;
    });
  const deleteView = "Are you sure you want to delete this view?";
  await test.step("Inbox, Triage renamed, deleted from Web's views", async () => {
    await chooseOnRow(page, "Inbox", "Delete");
    await confirmed(page, deleteView, "Delete", `DELETE /api/v0/views/${w.triage.id}`, 204);
    await expect.poll(() => shownFavorites(page)).toEqual(["Roadmap", "Core API", "Sprint one"]);
    expect(favoritesReads(watch, slug), "her favorites not read since the sidebar mounted again").toBe(reads);
  });
  await test.step("The lists' answers let through, newer now: the new names stay", async () => {
    await Promise.all(releases.map((release) => release()));
    await readsSettled(recorded);
    expect(await shownFavorites(page)).toEqual(["Roadmap", "Core API", "Sprint one"]);
  });

  await test.step("Roadmap deleted from the workspace's views", async () => {
    await moveWithinApp(page, workspaceViewsPath(slug), rowMenu(page, "Roadmap"));
    await chooseOnRow(page, "Roadmap", "Delete");
    await confirmed(page, deleteView, "Delete", `DELETE /api/v0/views/${w.roadmap.id}`, 204);
    await expect.poll(() => shownFavorites(page)).toEqual(["Core API", "Sprint one"]);
    expect(favoritesReads(watch, slug)).toBe(reads);
    expect(await storedFavorites(db, alice.id, w.acme.id)).toEqual(hers.map((f, n) => storedOf(f, n > 1)));
    expect(await storedFavorites(db, bob.id, w.acme.id)).toEqual(his.map((f) => storedOf(f, true)));
    expect([watch.apiFailures, watch.oldApiRequests, watch.pageErrors]).toEqual([[], [], []]);
    await expectQuietConsole(page, watch);
  });
});

test("H16 (page): alice archives and deletes projects whose parts she favors", async ({
  api,
  db,
  signedInPage,
}, testInfo) => {
  const w = await favoritesWorld(api, testInfo);
  const { alice, slug, web } = w;
  const [arc, doomed] = await Promise.all([
    createProject(api, alice.token, slug, { name: "Arc", identifier: "ARC" }),
    createProject(api, alice.token, slug, { name: "Doomed", identifier: "DMD" }),
  ]);
  expect((await changeProject(api, alice.token, arc.id, { cycle_view: true })).status, "Arc's cycles on").toBe(200);
  const plan = await createCycle(api, alice.token, arc.id, { name: "Plan" });
  const hers = await favorAll(api, alice.token, slug, [
    { entity_type: "project", entity_id: web.id },
    { entity_type: "folder", name: "Pins" },
    { entity_type: "project", entity_id: doomed.id },
    { entity_type: "cycle", entity_id: plan.id },
    { entity_type: "project", entity_id: arc.id },
  ]);

  const page = await signedInPage(alice.tokens);
  const watch = await watchPage(page);
  const recorded = recordApi(page);
  await page.goto(`/${slug}/projects`);
  await favoritesToggle(page).click();
  await expect.poll(() => shownFavorites(page)).toEqual(["Arc", "Plan", "Doomed", "Pins", "Web"]);
  const archives = mainSidebar(page).getByRole("link", { name: "Archives", exact: true });
  await test.step("The archived projects, and back: their code loaded before any route is (WebKit's preloads)", async () => {
    await archives.click();
    await expectArrival(page, `/${slug}/projects/archives`);
    await expect(page.getByText("No projects archived", { exact: true })).toBeVisible();
    await readsSettled(recorded);
    await page.goBack();
    await expect(page.getByRole("article", { name: "Arc", exact: true })).toBeVisible();
  });

  await test.step("Arc archived from its settings, which have no app sidebar", async () => {
    // Back on the projects, the sidebar mounted again, Arc's favorites are gone while the read of hers it may make
    // is held.
    await cardSettings(page, arc);
    await readsSettled(recorded);
    const archiveRead = await holdAnswer(page, "GET", favoritesPath(slug));
    await page.getByRole("button", { name: "Archive", exact: true }).click();
    await confirmed(page, "Archive Arc", "Archive", `POST /api/v0/projects/${arc.id}/archive`, 200);
    await expectArrival(page, `/${slug}/projects`);
    await expect.poll(() => shownFavorites(page)).toEqual(["Doomed", "Pins", "Web"]);
    await archiveRead();
    await readsSettled(recorded);
    expect(await shownFavorites(page)).toEqual(["Doomed", "Pins", "Web"]);
  });

  await test.step("Arc restored from the archived projects: none of its favorites back", async () => {
    await archives.click();
    await page.getByRole("main").getByRole("button", { name: "Restore" }).click();
    await confirmed(page, "Restore Arc", "Restore", `POST /api/v0/projects/${arc.id}/unarchive`, 200);
    await expectArrival(page, `/${slug}/projects`);
    await expect(page.getByRole("article", { name: "Arc", exact: true })).toBeVisible();
    expect(await shownFavorites(page)).toEqual(["Doomed", "Pins", "Web"]);
    await dismissToasts(page);
  });

  await test.step("Doomed deleted from its settings, by its name and the words: gone as Arc's were, the read again held", async () => {
    await cardSettings(page, doomed);
    await readsSettled(recorded);
    const deleteRead = await holdAnswer(page, "GET", favoritesPath(slug));
    await deleteButton(page).click();
    await page.locator("#projectName").fill("Doomed");
    await page.locator("#confirmDelete").fill("delete my project");
    await confirmed(page, "Delete project", "Delete project", `DELETE /api/v0/projects/${doomed.id}`, 204);
    await expectArrival(page, `/${slug}/projects`);
    await expect.poll(() => shownFavorites(page)).toEqual(["Pins", "Web"]);
    await deleteRead();
    await readsSettled(recorded);
  });
  await test.step("Arc's went with its archive", async () => {
    // Doomed's goes by its deletion's job, after nerve answered (as H16 (API) waits).
    await expect
      .poll(() => storedFavorites(db, alice.id, w.acme.id), { message: "Doomed's deleted by its job", timeout: 15_000 })
      .toEqual(hers.map((f, n) => storedOf(f, n > 1)));
    expect([watch.apiFailures, watch.oldApiRequests, watch.pageErrors]).toEqual([[], [], []]);
    await expectQuietConsole(page, watch);
  });
  await test.step("Loaded again (its console not checked after, M6-M8-09)", async () => {
    // Arc restored, nerve lists none of its favorites either.
    await page.reload();
    await expect.poll(() => shownFavorites(page)).toEqual(["Pins", "Web"]);
  });
});

// Nia, Web's guest, leaves it from her sidebar: her favorites of Web and of its cycle Sprint leave it at once, Roadmap
// kept, her page reading none, though nerve keeps them, hidden; loaded again, Roadmap alone; bob, removed from Web
// elsewhere, lists his of Web and of its module Core until his next read, then Roadmap alone.
test("H16 (page): nia leaves Web from her sidebar, and its favorites go", async ({
  api,
  baseURL,
  browser,
  db,
  signedInPage,
}, testInfo) => {
  const w = await favoritesWorld(api, testInfo);
  const { alice, bob, nia, slug, web } = w;
  const roadmap: FavoriteCreate = { entity_type: "view", entity_id: w.roadmap.id };
  const webFavorite: FavoriteCreate = { entity_type: "project", entity_id: web.id };
  const [hers, his] = await Promise.all([
    favorAll(api, nia.token, slug, [webFavorite, { entity_type: "cycle", entity_id: w.sprint.id }, roadmap]),
    favorAll(api, bob.token, slug, [webFavorite, { entity_type: "module", entity_id: w.core.id }, roadmap]),
  ]);

  const page = await signedInPage(nia.tokens);
  const watch = await watchPage(page);
  await page.goto(`/${slug}/projects`);
  await favoritesToggle(page).click();
  await expect.poll(() => shownFavorites(page)).toEqual(["Roadmap", "Sprint", "Web"]);
  await projectAction(page, web, "Leave project");
  await page.locator("#projectName").fill("Web");
  await page.locator("#confirmLeave").fill("Leave Project");
  await confirmed(page, "Leave Project", "Leave Project", `POST /api/v0/projects/${web.id}/leave`, 204);
  await expect.poll(() => shownFavorites(page)).toEqual(["Roadmap"]);
  expect(favoritesReads(watch, slug), "her favorites read as the page loaded, and not since").toBe(1);
  expect(await storedFavorites(db, nia.id, w.acme.id), "nerve keeps a leaver's favorites").toEqual(
    hers.map((f) => storedOf(f))
  );
  expect([watch.apiFailures, watch.oldApiRequests, watch.pageErrors]).toEqual([[], [], []]);
  await expectQuietConsole(page, watch);
  await page.reload();
  await expect.poll(() => shownFavorites(page)).toEqual(["Roadmap"]);

  // bob's page, open as alice removes him from Web through the API: his favorites of it shown until his next read.
  const other = await anotherBrowser(browser, baseURL ?? "", bob.tokens);
  const otherWatch = await watchPage(other.page);
  await other.page.goto(`/${slug}/projects`);
  await favoritesToggle(other.page).click();
  await expect.poll(() => shownFavorites(other.page)).toEqual(["Roadmap", "Core", "Web"]);
  const membership = await projectMembershipOf(api, alice.token, web.id, bob.id);
  expect(await projectMemberWrites(api, web.id).remove(alice.token, membership)).toEqual({ status: 204 });
  expect(await shownFavorites(other.page)).toEqual(["Roadmap", "Core", "Web"]);
  expect([otherWatch.apiFailures, otherWatch.oldApiRequests, otherWatch.pageErrors]).toEqual([[], [], []]);
  await expectQuietConsole(other.page, otherWatch);
  await other.page.reload();
  await expect.poll(() => shownFavorites(other.page)).toEqual(["Roadmap"]);
  expect(await storedFavorites(db, bob.id, w.acme.id)).toEqual(his.map((f) => storedOf(f)));
  await other.close();
});
