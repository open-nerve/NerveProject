import type { Locator, Page } from "@playwright/test";

import { expectArrival } from "../../fixtures/addresses";
import { cyclesPath } from "../../fixtures/cycle-pages";
import { dayFromToday } from "../../fixtures/days";
import { deferred } from "../../fixtures/deferred";
import { tabKey } from "../../fixtures/keys";
import { retryButton } from "../../fixtures/locators/controls";
import { modulesPath } from "../../fixtures/module-pages";
import { cycleListWorld, moduleListWorld } from "../../fixtures/planning-list-pages";
import { holdAnswer, problem } from "../../fixtures/requests";

import { expect, test } from "../../fixtures/test";

// G19, the preview of a cycle and of a module beside its project's list (M6 P5a spec 2.5, P6a spec 2.6): it has one
// Close through all that it comes to. A press begun on it as the preview is read, and ended once it shows what came of
// that, closes it.

/**
 * Previews the one of id in the list at path, its row read, its progress not given yet, and presses Close twice: nerve
 * refuses the progress meanwhile, and then, the preview opened again and asked to read again, gives it. The pointer goes
 * down on Close before nerve answers, and up where it went down.
 */
async function closesWhateverComes(page: Page, path: string, domain: "cycles" | "modules", id: string): Promise<void> {
  const progress = `/api/v0/${domain}/${id}/progress`;
  const heading = page.getByRole("heading", { name: "Now", exact: true });
  const failure = page.getByRole("alert");
  const refuse = async () => {
    const released = deferred();
    await page.route(
      (url) => url.pathname === progress,
      async (route) => {
        await released.promise;
        await route.fulfill(problem(503, "Service Unavailable", "server_busy"));
      },
      { times: 1 }
    );
    await page.goto(`${path}?${domain === "cycles" ? "peekCycle" : "peekModule"}=${id}`);
    await expect(heading).toBeVisible();
    return released.resolve;
  };
  const pressedAs = async (answer: () => unknown, shown: Locator, gone: Locator) => {
    const close = page.getByRole("button", { name: "Close", exact: true });
    const at = await close.boundingBox();
    if (!at) throw new Error("the preview has no Close");
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
    await page.mouse.down();
    await answer();
    await expect(shown).toBeVisible();
    await expect(gone).toHaveCount(0);
    expect(await close.boundingBox()).toEqual(at);
    await page.mouse.up();
    await expectArrival(page, path);
    await expect(shown).toHaveCount(0);
  };

  await test.step("by then why nerve did not give its progress, its sidebar gone", async () => {
    await pressedAs(await refuse(), failure, heading);
  });
  await test.step("by then its sidebar again, read on a retry", async () => {
    (await refuse())();
    await expect(failure).toBeVisible();
    const release = await holdAnswer(page, "GET", progress);
    await retryButton(failure).click();
    await pressedAs(release, heading, failure);
  });
}

test("G19 (page): a press on the Close of a cycle's preview, begun as it is read, closes it whatever is shown by its end", async ({
  api,
  signedInPage,
}, testInfo) => {
  const w = await cycleListWorld(api, testInfo);
  const cycle = await w.cycle("Now");
  const page = await signedInPage(w.mem.tokens);
  await closesWhateverComes(page, cyclesPath(w.slug, w.web.id), "cycles", cycle.id);
});

test("G19 (page): a press on the Close of a module's preview, begun as it is read, closes it whatever is shown by its end", async ({
  api,
  signedInPage,
}, testInfo) => {
  const w = await moduleListWorld(api, testInfo);
  const made = await w.module("Now");
  const page = await signedInPage(w.mem.tokens);
  await closesWhateverComes(page, modulesPath(w.slug, w.web.id), "modules", made.id);
});

/**
 * Previews the one of name in the list at path by its row's "More details", twice, from the keyboard alone, the pointer
 * nowhere near: by the button again, and by the preview's Close.
 */
async function hasTheFocusAgain(page: Page, path: string, name: string): Promise<void> {
  await page.goto(path);
  const options = page.getByRole("button", { name: `${name} options`, exact: true });
  const row = options.locator("xpath=ancestor::*[count(.//button) >= 3][1]");
  const more = row.getByRole("button", { name: "More details", exact: true });
  const preview = page.getByRole("region", { name, exact: true });
  const close = preview.getByRole("button", { name: "Close", exact: true });
  for (const closes of [more, close]) {
    await more.focus();
    await expect(more).toBeInViewport();
    expect((await more.boundingBox())!.height).toBeGreaterThan(10);
    await page.keyboard.press("Enter");
    await expect(close).toBeVisible();
    await expect(more).toBeFocused();
    await closes.focus();
    await page.keyboard.press("Enter");
    await expect(preview).toHaveCount(0);
    await expect(more).toBeFocused();
  }
}

test("G19 (page): on a wide window the button that previews a cycle keeps the focus as the preview opens beside the list, and has it again as that closes", async ({
  api,
  signedInPage,
}, testInfo) => {
  const w = await cycleListWorld(api, testInfo);
  await w.cycle("Now", { start_date: dayFromToday(-7), end_date: dayFromToday(7) });
  await w.cycle("Later", { start_date: dayFromToday(10), end_date: dayFromToday(20) });
  const page = await signedInPage(w.mem.tokens);
  await hasTheFocusAgain(page, cyclesPath(w.slug, w.web.id), "Now");
  await hasTheFocusAgain(page, cyclesPath(w.slug, w.web.id), "Later");
});

test("G19 (page): on a wide window the button that previews a module keeps the focus as the preview opens beside the list, and has it again as that closes", async ({
  api,
  signedInPage,
}, testInfo) => {
  const w = await moduleListWorld(api, testInfo);
  await w.module("Now");
  const page = await signedInPage(w.mem.tokens);
  await hasTheFocusAgain(page, modulesPath(w.slug, w.web.id), "Now");
});

// Close stays at the preview's top as the rest scrolls: Shift+Tab, which scrolls up to each control, leaves none of them
// under it.
test("G19 (page): Shift+Tab up a module's preview, in a window too low for it, goes to no control under its Close", async ({
  api,
  browserName,
  signedInPage,
}, testInfo) => {
  const w = await moduleListWorld(api, testInfo);
  const made = await w.module("Now");
  await w.item("Plan", { module_ids: [made.id] });
  const page = await signedInPage(w.mem.tokens);
  const preview = page.getByRole("region", { name: "Now", exact: true });
  const close = preview.getByRole("button", { name: "Close", exact: true });
  await page.goto(`${modulesPath(w.slug, w.web.id)}?peekModule=${made.id}`);
  for (const height of [300, 340, 380, 420]) {
    await page.setViewportSize({ width: 1280, height });
    await preview.getByRole("tab", { name: "Assignees", exact: true }).focus();
    const under: string[] = [];
    const stops: string[] = [];
    while (!(await close.evaluate((button) => button === document.activeElement))) {
      const { name, isUnder } = await preview.evaluate((panel) => {
        const at = document.activeElement;
        if (!at || !panel.contains(at)) throw new Error("the focus has left the preview");
        const row = panel.querySelector('[aria-label="Close"]')?.parentElement;
        const isUnder = at.getBoundingClientRect().top < (row?.getBoundingClientRect().bottom ?? 0);
        return { name: at.getAttribute("aria-label") ?? at.textContent ?? "", isUnder };
      });
      if (isUnder) under.push(name);
      stops.push(name);
      await page.keyboard.press(`Shift+${tabKey(browserName)}`);
    }
    expect(under, `${height} high`).toEqual([]);
    expect(stops).toEqual(["Assignees", "Progress", "Members", "Lead", "Date range", "Planned"]);
  }
});
