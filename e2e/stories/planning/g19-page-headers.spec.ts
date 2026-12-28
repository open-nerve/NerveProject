import type { Page } from "@playwright/test";

import { itemMenu } from "../../fixtures/cycle-pages";
import { cycleListWorld, moduleListWorld } from "../../fixtures/planning-list-pages";
import { holdAnswer } from "../../fixtures/requests";
import { expect, test } from "../../fixtures/test";

// G19, the header of a cycle's and of a module's page (M6 P5a spec 2.5, P6a spec 2.6): its sidebar's toggle is there
// before nerve has given the page's cycle or module, whose menu comes after it, at the header's end. The toggle stays
// where it is as that comes, so that a press begun just before still reaches it, and no name is so long that it covers
// the toggle or takes it off the page, at any width.

/** Long enough to fill the header of a narrow window. */
const NAME = "Everything the autumn release still needs before it can go out";

/**
 * Opens the page at path, wide, on a tablet and on a phone, nerve's answers that give it what it is of (reads) held: the pointer goes
 * down on the sidebar's toggle, the answers come, and it goes up where it went down.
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
      await expect(itemMenu(page, NAME)).toHaveCount(0);
      const pressed = await toggle.getAttribute("aria-pressed");
      const before = await toggle.boundingBox();
      if (!before) throw new Error("the toggle is not shown");
      await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
      await page.mouse.down();
      await release();
      const menu = itemMenu(page, NAME);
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
  const cycle = await w.cycle(NAME);
  const page = await signedInPage(w.mem.tokens);
  await pressedAsItComes(page, w.path(cycle.id), [`/api/v0/cycles/${cycle.id}`, `/api/v0/projects/${w.web.id}/cycles`]);
});

test("G19 (page): a module's page's sidebar toggle takes a press that began before nerve gave the module", async ({
  api,
  signedInPage,
}, testInfo) => {
  const w = await moduleListWorld(api, testInfo);
  const made = await w.module(NAME);
  const page = await signedInPage(w.mem.tokens);
  await pressedAsItComes(page, w.path(made.id), [`/api/v0/modules/${made.id}`, `/api/v0/projects/${w.web.id}/modules`]);
});
