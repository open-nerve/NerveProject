import { expect, type Locator, type Page, type TestInfo } from "@playwright/test";

import { expectArrival } from "./addresses";
import {
  addProjectMembers,
  changeProject,
  changeRole,
  createProject,
  createWorkspace,
  inviteAndAccept,
  slugFor,
  type Api,
  type Project,
} from "./api";
import { accountId, emailFor, type AuthTokens } from "./auth";
import { registerOnboarded } from "./people";

// A project's cycle pages (M6 P5a spec 2.5, 2.6, 2.9), as a person uses them: their addresses, what a story finds on
// them by role and name, a cycle's calendar, and the world of their stories; the module pages' stories find their
// menus and calendars by these too (module-pages.ts). A page story and the API story of its number assert the same rows
// of the database (assert/planning.ts).

/** One of the world's people: his address, his id, and the tokens of his sign-in, which his first browser takes. */
interface Person {
  email: string;
  id: string;
  tokens: AuthTokens;
}

/** Signs label up for this run of the test, onboarded, and gives the person. */
async function person(api: Api, testInfo: TestInfo, label: string): Promise<Person> {
  const email = emailFor(testInfo, label);
  const tokens = await registerOnboarded(api, email);
  return { email, id: await accountId(api, tokens.access_token), tokens };
}

/**
 * Acme's world of the cycle pages' stories: the admin's workspace Acme and its project Web; mem and nia, members of
 * both; gus, a guest of both; and wanda, Acme's admin and Web's guest. Web's guests do not see every work item (M4
 * design 3.4): nerve shows wanda only her own there, so she writes none of its cycles, as gus does not (P5a fix F1,
 * spec R8). Web's cycles are on unless cyclesOn is false: a new project's are off.
 */
export async function cyclePagesWorld(api: Api, testInfo: TestInfo, cyclesOn = true) {
  const [admin, mem, nia, gus, wanda] = await Promise.all(
    ["admin", "mem", "nia", "gus", "wanda"].map((label) => person(api, testInfo, label))
  );
  if (!admin || !mem || !nia || !gus || !wanda) throw new Error("the world's people were not registered");
  const slug = slugFor(testInfo);
  const token = admin.tokens.access_token;
  await createWorkspace(api, token, { name: "Acme", slug });
  await (
    [
      [mem, 15],
      [nia, 15],
      [gus, 5],
      [wanda, 15],
    ] as const
  ).reduce(async (previous, [one, role]) => {
    await previous;
    await inviteAndAccept(api, token, slug, { email: one.email, token: one.tokens.access_token }, role);
  }, Promise.resolve());
  const web = await createProject(api, token, slug, { name: "Web", identifier: "WEB" });
  await addProjectMembers(api, token, web.id, [
    { member_id: mem.id, role: 15 },
    { member_id: nia.id, role: 15 },
    { member_id: gus.id, role: 5 },
    { member_id: wanda.id, role: 5 },
  ]);
  await changeRole(api, token, slug, wanda.id, 20);
  if (cyclesOn) await turnCycles(api, token, web, true);
  return { admin, mem, nia, gus, wanda, slug, web, token };
}

/** Turns the cycles of project on or off, as its admin of token. */
export async function turnCycles(api: Api, token: string, project: Project, on: boolean): Promise<void> {
  const turned = await changeProject(api, token, project.id, { cycle_view: on });
  expect(turned.status, `${project.name}'s cycles turned ${on ? "on" : "off"}: ${JSON.stringify(turned)}`).toBe(200);
}

/** The address of the cycles list of the project of projectId in the workspace of slug. */
export function cyclesPath(slug: string, projectId: string): string {
  return `/${slug}/projects/${projectId}/cycles`;
}

/** The address of the page of the cycle of id of that project. */
export function cyclePath(slug: string, projectId: string, id: string): string {
  return `${cyclesPath(slug, projectId)}/${id}`;
}

/** The address of that project's archive of cycles. */
export function archivedCyclesPath(slug: string, projectId: string): string {
  return `/${slug}/projects/${projectId}/archives/cycles`;
}

/**
 * Goes to the cycles list of the project of projectId, which page shows, by its link in the sidebar's project: within
 * the app, as a person does, not by a load of another document after this one's (Firefox then serves the fonts the
 * document before loaded, and about ten seconds later reports the font its root preloads as unused, however long
 * after the first the second load comes; M6 P5b T16).
 */
export async function openCyclesList(page: Page, slug: string, projectId: string): Promise<void> {
  const list = cyclesPath(slug, projectId);
  await page
    .getByRole("link", { name: "Cycles", exact: true })
    .and(page.locator(`a[href="${list}"]`))
    .first()
    .click();
  await expectArrival(page, list);
}

/** The part of a cycles list named name: the card of the cycle in progress, or a section of the others. */
export function cycleSection(page: Page, name: "Active cycle" | "Upcoming cycle" | "Completed cycle"): Locator {
  return page.getByRole("region", { name, exact: true });
}

/** The heading of the section of name of a cycles list, which opens and closes it: named by its title and count. */
export function sectionToggle(page: Page, name: "Upcoming cycle" | "Completed cycle"): Locator {
  return cycleSection(page, name).getByRole("button", { name: new RegExp(`^${name}`) });
}

/**
 * The ids of the cycles whose pages the links within lead to, each once, in the order of the links: a list's rows, an
 * archive's, the card's cycle.
 */
export async function linkedCycles(within: Locator): Promise<string[]> {
  const hrefs = await within
    .locator('a[href*="/cycles/"]')
    .evaluateAll((links) => links.map((link) => link.getAttribute("href") ?? ""));
  return [...new Set(hrefs.map((href) => href.slice(href.lastIndexOf("/") + 1)))];
}

/** The row of the cycle of id, named name, on page's list or archive: its link, its facts and its menu. */
export function cycleRow(page: Page, id: string, name: string): Locator {
  return page
    .locator("div.relative")
    .filter({ has: page.locator(`a[href$="/cycles/${id}"]`) })
    .filter({ has: itemMenu(page, name) })
    .last();
}

/**
 * The button of the menu of the item of name, a cycle or a module, on its row, its card or its page: named by it
 * (common.item_options).
 */
export function itemMenu(page: Page, name: string): Locator {
  return page.getByRole("button", { name: `${name} options`, exact: true });
}

/**
 * The entries of menu, a cycle's or a module's menu that is open, as it offers them: each by its title, marked
 * "(disabled)" when it may not be chosen.
 */
export async function entriesOf(menu: Locator): Promise<string[]> {
  await expect(menu.getByRole("menuitem").first()).toBeVisible();
  return menu
    .getByRole("menuitem")
    .evaluateAll((items) =>
      items.map(
        (item) =>
          `${item.querySelector("h5")?.textContent ?? ""}${item.matches(":disabled,[aria-disabled=true]") ? " (disabled)" : ""}`
      )
    );
}

/**
 * The entries of the menu of the cycle or the module of name, which page shows, opened by its button (entriesOf). The
 * menu is closed again by Escape.
 */
export async function menuEntries(page: Page, name: string): Promise<string[]> {
  await itemMenu(page, name).click();
  const menu = page.getByRole("menu");
  const entries = await entriesOf(menu);
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  return entries;
}

/**
 * How many entries the right-click menus of page's rows hold, and how many of them take the focus given to each. A
 * row's right-click menu stays in the page while closed, to be measured, and is inert then (M3 ruling F-14): none of
 * its entries takes the focus. Asked while every one is closed.
 */
export async function rowMenusKept(page: Page): Promise<{ entries: number; focusable: number }> {
  return page.locator('[data-context-menu="true"] [role="menuitem"]').evaluateAll((items) => ({
    entries: items.length,
    focusable: items.filter((item) => {
      if (item instanceof HTMLElement) item.focus();
      return item.ownerDocument.activeElement === item;
    }).length,
  }));
}

/** Chooses entry from the menu of the cycle or the module of name, which page shows. */
export async function chooseFromMenu(page: Page, name: string, entry: string): Promise<void> {
  await itemMenu(page, name).click();
  await page.getByRole("menu").getByRole("menuitem", { name: entry, exact: true }).click();
}

/** The calendar a cycle's or a module's days open in (DateRangeDropdown's), named as its button is. */
export function calendarOf(page: Page): Locator {
  return page.getByRole("dialog", { name: "Date range", exact: true });
}

/**
 * Opens the calendar of button and picks days, YYYY-MM-DD each, one after another, as a range's days are picked: each
 * in its month, chosen by the calendar's year and month. The calendar stays open.
 */
export async function pickDays(page: Page, button: Locator, days: readonly string[]): Promise<void> {
  await button.click();
  const calendar = calendarOf(page);
  await expect(calendar).toBeVisible();
  await days.reduce(async (previous, day) => {
    await previous;
    const [year = "", month = ""] = day.split("-");
    await calendar.getByRole("combobox", { name: "Choose the Year" }).selectOption(year);
    await calendar.getByRole("combobox", { name: "Choose the Month" }).selectOption(String(Number(month) - 1));
    await calendar.locator(`[data-day="${day}"] button`).click();
  }, Promise.resolve());
}

/** A month's short name, by its number. */
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * The days start to end, YYYY-MM-DD each, as a cycle's row and its sidebar, or a module's row, show them
 * (MergedDateDisplay): the days of the project's calendar, whatever the browser's time zone (R6).
 */
export function shownDays(start: string, end: string): string {
  const [sy = "", sm = "", sd = ""] = start.split("-");
  const [ey = "", em = "", ed = ""] = end.split("-");
  const [smon, emon] = [MONTHS[Number(sm) - 1], MONTHS[Number(em) - 1]];
  if (sy !== ey) return `${smon} ${sd}, ${sy} - ${emon} ${ed}, ${ey}`;
  return sm === em ? `${smon} ${sd} - ${ed}, ${sy}` : `${smon} ${sd} - ${emon} ${ed}, ${sy}`;
}

/** A day, YYYY-MM-DD, as a cycle's or a module's form shows it (renderFormattedDate): "Mar 01, 2031". */
export function shownDay(day: string): string {
  const [year = "", month = "", date = ""] = day.split("-");
  return `${MONTHS[Number(month) - 1]} ${date}, ${year}`;
}
