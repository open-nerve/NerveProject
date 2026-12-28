import type { Page } from "@playwright/test";

import { emailFor, shownNameOf } from "../../fixtures/auth";
import { expectArrival } from "../../fixtures/auth-pages";
import { speakChinese, wordsOf } from "../../fixtures/chinese";
import { expect, test } from "../../fixtures/test";
import { addressIn, NAMES, stopsOf, type Tour, type TourWorld } from "../../fixtures/whole-app-pages";
import { onboard, settingsWorld, workspaceWorld } from "../../fixtures/whole-app-world";

// S7, every page in Chinese: the signed-in pages of the whole app's tour (fixtures/whole-app-pages.ts), loaded by an
// account whose language is zh-CN, show and read nothing in English but what the account's world is called and the
// words Chinese keeps. What a press opens, menus and dialogs, is s7-chinese.spec.ts's and s7-chinese-project.spec.ts's.

// What nerve writes in English for a new project, whatever its admin's language, and what Chinese has no word for.
const STATES = ["Backlog", "Todo", "In Progress", "Done", "Cancelled"];
const KEPT = ["Nerve", "Webhook", "webhook", "URL", "API", "ID", "IP", "ASCII", "UTC", "https", "http"];
/** Addresses, emails and ids, and the event, the calls and the client that the webhook's and the call log's pages name. */
const WRITTEN =
  /https?:\/\/[^\s，。]+|\S+@\S+|[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}|webhook\.ping|(?:(?:POST|PATCH) )?\/api\/v0\/\S+|^node$/g;

/** The words page shows, once it has loaded what it shows: the same twice, nothing on its way. */
async function settledWords(page: Page): Promise<string[]> {
  await page.waitForLoadState("networkidle");
  let words: string[] = [];
  await expect
    .poll(async () => {
      const before = words;
      words = await wordsOf(page.locator("body"));
      return words.length > 0 && words.join("\n") === before.join("\n");
    })
    .toBe(true);
  return [await page.title(), ...words];
}

/** Expects page to show no English word but known ones, wherever in its texts they are. */
async function expectNoEnglish(page: Page, known: string[], where: string): Promise<void> {
  const longestFirst = [...known, ...STATES, ...KEPT].toSorted((a, b) => b.length - a.length);
  const left = (await settledWords(page)).filter((text) =>
    /[A-Za-z]{2}/.test(longestFirst.reduce((rest, word) => rest.replaceAll(word, ""), text.replace(WRITTEN, "")))
  );
  expect.soft(left, where).toEqual([]);
}

/** Visits the pages of tour one after another; after runs once a page is judged, with its route. */
async function visit(page: Page, tour: Tour, w: TourWorld, known: string[], after?: (route: string) => Promise<void>) {
  const all = ["Acme", "WEB", "OLD", ...Object.values(NAMES), ...Object.values(w), ...known];
  // the same address in another layout is the list's own step below
  const stops = stopsOf(tour).filter(({ page: name }) => name !== "the work items, as a board");
  await stops.reduce(async (prior, stop) => {
    await prior;
    await test.step(stop.page, async () => {
      await page.goto(addressIn(stop.address ?? stop.route, w));
      if (stop.redirectsTo) await expectArrival(page, addressIn(stop.redirectsTo, w));
      await expectNoEnglish(page, all, stop.page);
      if (stop.page === "the work items, as a list")
        await ["看板布局", "日历布局", "表格布局"].reduce(async (before, layout) => {
          await before;
          const button = page.getByRole("button", { name: layout, exact: true });
          await button.click();
          await expect(button).toHaveAttribute("aria-pressed", "true");
          await expectNoEnglish(page, all, `${stop.page}, then ${layout}`);
        }, Promise.resolve());
    });
    await after?.(stop.route);
  }, Promise.resolve());
}

test("S7 (page): the pages of the workspace and of its project, the work items in each layout among them, as an account whose language is Chinese loads them", async ({
  api,
  signedInPage,
}, testInfo) => {
  test.setTimeout(180_000);
  const { ada, w } = await workspaceWorld(api, testInfo);
  await speakChinese(api, ada);
  const page = await signedInPage(ada);
  const people = ["ada", "bob"].map((who) => shownNameOf(emailFor(testInfo, who)));
  await visit(page, "workspace", w, people, async (route) => {
    if (route === "/onboarding") await onboard(api, ada.access_token);
  });
});

test("S7 (page): the workspace's settings, its project's and the account's, as an account whose language is Chinese loads them", async ({
  api,
  signedInPage,
}, testInfo) => {
  test.setTimeout(180_000);
  const { ada, w } = await settingsWorld(api, testInfo);
  await speakChinese(api, ada);
  await visit(await signedInPage(ada), "settings", w, [shownNameOf(emailFor(testInfo))]);
});
