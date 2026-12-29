import type { Page } from "@playwright/test";

import { itemMenu } from "../../fixtures/cycle-pages";
import { favoriteLink, favoritesToggle } from "../../fixtures/favorite-pages";
import { createFavorite } from "../../fixtures/favorites";
import { modulePath, modulesPath, turnModules } from "../../fixtures/module-pages";
import { createModule } from "../../fixtures/modules";
import { LONG_NAME, expectInSight } from "../../fixtures/page-header";
import { cycleListWorld, moduleListWorld } from "../../fixtures/planning-list-pages";
import { holdAnswer } from "../../fixtures/requests";
import { expect, test } from "../../fixtures/test";

// G19, the header of a cycle's and of a module's page (M6 P5a spec 2.5, P6a spec 2.6): its sidebar's toggle is there
// before nerve has given the page's cycle or module, whose menu comes after it, at the header's end. The toggle stays
// where it is as that comes, so that a press begun just before still reaches it, and no name is so long that it covers
// the toggle or takes it off the page, at any width.

/**
 * Opens the page at path, wide, on a tablet and on a phone, nerve's answers that give it what it is of (reads) held:
 * the pointer goes down on the sidebar's toggle, the answers come, and it goes up where it went down.
 */
async function pressedAsItComes(page: Page, path: string, reads: string[]): Promise<void> {
  for (const [width, height] of [
    [1280, 720],
    // the narrowest that has every control of the header, beside the open sidebar of the projects
    [768, 1024],
    [390, 844],
  ] as const) {
    await test.step(`${width} wide`, async () => {
      await page.setViewportSize({ width, height });
      const release = await holdAnswer(page, "GET", (pathname) => reads.includes(pathname), Infinity);
      await page.goto(path);
      const toggle = page.getByRole("button", { name: "Toggle details", exact: true });
      await expect(toggle).toHaveAttribute("aria-pressed", /true|false/);
      await expect(itemMenu(page, LONG_NAME)).toHaveCount(0);
      const pressed = await toggle.getAttribute("aria-pressed");
      const before = await toggle.boundingBox();
      if (!before) throw new Error("the toggle is not shown");
      await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
      await page.mouse.down();
      await release();
      const menu = itemMenu(page, LONG_NAME);
      await expect(menu).toBeVisible();
      expect(await toggle.boundingBox()).toEqual(before);
      expect((await menu.boundingBox())?.x).toBeGreaterThan(before.x + before.width);
      await page.mouse.up();
      await expect(toggle).toHaveAttribute("aria-pressed", pressed === "true" ? "false" : "true");
      await page.unrouteAll({ behavior: "wait" });
    });
  }
}

test("G19 (page): a cycle's page's sidebar toggle takes a press that began before nerve gave the cycle", async ({
  api,
  signedInPage,
}, testInfo) => {
  const w = await cycleListWorld(api, testInfo);
  const cycle = await w.cycle(LONG_NAME);
  const page = await signedInPage(w.mem.tokens);
  await pressedAsItComes(page, w.path(cycle.id), [`/api/v0/cycles/${cycle.id}`, `/api/v0/projects/${w.web.id}/cycles`]);
});

test("G19 (page): a module's page's sidebar toggle takes a press that began before nerve gave the module", async ({
  api,
  signedInPage,
}, testInfo) => {
  const w = await moduleListWorld(api, testInfo);
  const made = await w.module(LONG_NAME);
  const page = await signedInPage(w.mem.tokens);
  await pressedAsItComes(page, w.path(made.id), [`/api/v0/modules/${made.id}`, `/api/v0/projects/${w.web.id}/modules`]);
});

// A page loaded with its sidebar open has nothing that opened it, to which its Close could give the focus back: the
// header's toggle, which opens it again, has it then.
test("G19 (page): the Close of the sidebar a cycle's or a module's page came with gives the focus to the header's toggle", async ({
  api,
  signedInPage,
}, testInfo) => {
  const w = await cycleListWorld(api, testInfo);
  await turnModules(api, w.token, w.web, true);
  const cycle = await w.cycle("Sprint");
  const made = await createModule(api, w.token, w.web.id, { name: "Beta" });
  const page = await signedInPage(w.mem.tokens);
  for (const [name, path] of [
    ["Sprint", w.path(cycle.id)],
    ["Beta", modulePath(w.slug, w.web.id, made.id)],
  ] as const) {
    await page.goto(path);
    const toggle = page.getByRole("button", { name: "Toggle details", exact: true });
    const sidebar = page.getByRole("region", { name, exact: true });
    const close = sidebar.getByRole("button", { name: "Close", exact: true });
    await close.click();
    await expect(sidebar).toHaveCount(0);
    await expect(toggle).toBeFocused();
    await page.keyboard.press("Enter");
    await close.focus();
    await page.keyboard.press("Enter");
    await expect(sidebar).toHaveCount(0);
    await expect(toggle).toBeFocused();
  }
});

// Nor has a page come to from a link that stays beside it: the link opened the page, not its sidebar.
test("G19 (page): the Close of the sidebar a cycle's page came with gives the focus to the header's toggle, not to the favorite that led there", async ({
  api,
  signedInPage,
}, testInfo) => {
  const w = await cycleListWorld(api, testInfo);
  const cycle = await w.cycle("Sprint");
  await createFavorite(api, w.mem.token, w.slug, { entity_type: "cycle", entity_id: cycle.id });
  const page = await signedInPage(w.mem.tokens);
  await page.goto(`/${w.slug}/projects`);
  await favoritesToggle(page).click();
  const link = favoriteLink(page, "Sprint");
  await link.focus();
  await page.keyboard.press("Enter");
  const sidebar = page.getByRole("region", { name: "Sprint", exact: true });
  const close = sidebar.getByRole("button", { name: "Close", exact: true });
  await expect(close).toBeVisible();
  await expect(link).toBeFocused();
  await close.focus();
  await page.keyboard.press("Enter");
  await expect(sidebar).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Toggle details", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(sidebar).toBeVisible();
});

// The order's button says its order where there is room for it, and is its icon alone elsewhere: the longest leaves Add
// Module in the page as well.
test("G19 (page): a modules list's header has Add Module in sight, whatever the list is ordered by", async ({
  api,
  signedInPage,
}, testInfo) => {
  const w = await moduleListWorld(api, testInfo);
  const page = await signedInPage(w.mem.tokens);
  const path = modulesPath(w.slug, w.web.id);
  const add = page.getByRole("button", { name: "Add Module", exact: true });
  await expectInSight(page, path, add, add, [1280]);
  await page.getByRole("button", { name: "Order by: Name", exact: true }).click();
  await page.getByRole("menuitem", { name: "Number of work items", exact: true }).click();
  await expectInSight(
    page,
    path,
    page.getByRole("button", { name: "Order by: Number of work items", exact: true }),
    add,
    [1280, 900, 768]
  );
});
