import { createProject, createWorkspace, slugFor } from "../../fixtures/api";
import { emailFor } from "../../fixtures/auth";
import { expectQuietConsole, watchPage } from "../../fixtures/browser";
import {
  cycleRow,
  cycleSection,
  cyclesPath,
  linkedCycles,
  sectionToggle,
  shownDays,
  turnCycles,
} from "../../fixtures/cycle-pages";
import { createCycle } from "../../fixtures/cycles";
import { registerOnboarded } from "../../fixtures/settings-pages";
import { clockTest as test, expect } from "../../fixtures/test";
import { anotherBrowser } from "../../fixtures/workspace-pages";

// G2's page version (M6 P5a spec 2.5, 2.9, R5, R6): a project's cycles list in its parts by the status nerve gives
// each cycle, read from its days on the project's calendar day (M6 design 3.2), never from the browser's. The API
// version is g2-cycle-status.spec.ts; a status is not stored, so neither asserts rows of the database.
//
// nerve's clock is a process's of its own (clockTest's clockWorld, as H2–H4 (page)), set at the start to noon in
// Shanghai two of its days on: Web's day holds, twelve hours from either of its midnights, however long the story runs,
// and the admin's browser keeps the real clock in Pago Pago (UTC-11), whose day is at most Shanghai's now, never Web's.
// Until M8 the story used nerve's real clock and chose the browser's zone by Shanghai's hour, and failed when a run
// crossed Shanghai's midnight (M6-M8-16; M8 P1a spec 2.10).

const shanghai = "Asia/Shanghai";
const pagoPago = "Pacific/Pago_Pago";

/** The calendar day, YYYY-MM-DD, that at falls on in the time zone zone. */
function dayAt(at: Date, zone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    at
  );
}

/** The calendar day, YYYY-MM-DD, days after day (before it when negative). */
function addDays(day: string, days: number): string {
  const at = new Date(`${day}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
}

/** Noon on day, Shanghai's day at now plus two: Shanghai keeps UTC+8 all year, so its noon is 04:00 UTC. */
function shanghaiNoonTwoDaysOn(now: Date): { at: Date; day: string } {
  const day = addDays(dayAt(now, shanghai), 2);
  return { at: new Date(`${day}T04:00:00Z`), day };
}

test("G2 (page): Web keeps Shanghai's time and the admin's browser another day's; of Web's cycles, those of Shanghai's yesterday and of last year are completed, today's current, tomorrow's and one ten days on upcoming, Icebox and Backlog drafts; his list shows today's in the card of the cycle in progress, the upcoming ones by their first days then the drafts by name, and the completed ones, closed until opened, in nerve's order, each with its days of Web's calendar", async ({
  clockWorld: world,
  browser,
}, testInfo) => {
  // two nerve processes, one after the other (as H2–H4 (page))
  test.setTimeout(60_000);
  const now = new Date();
  const { at, day } = shanghaiNoonTwoDaysOn(now);
  // In whole seconds, rounded up: nerve's clock starts at Web's noon or just after it.
  const offset = Math.ceil((at.getTime() - now.getTime()) / 1000);
  const { api, nerve } = await world.advance(`${offset}s`);
  const tokens = await registerOnboarded(api, emailFor(testInfo, "admin"));
  const token = tokens.access_token;
  const slug = slugFor(testInfo);
  await createWorkspace(api, token, { name: "Acme", slug });
  const web = await createProject(api, token, slug, { name: "Web", identifier: "WEB", timezone: shanghai });
  await turnCycles(api, token, web, true);
  expect(dayAt(new Date(), pagoPago), `the browser's day in ${pagoPago}, Shanghai's ${day} on nerve's clock`).not.toBe(
    day
  );

  // Created in this order, each before the one before it.
  const make = (name: string, start?: string, end?: string) =>
    createCycle(api, token, web.id, start && end ? { name, start_date: start, end_date: end } : { name });
  const lastYear = await make("Last year", "2025-01-01", "2025-01-14");
  const yesterday = await make("Yesterday", addDays(day, -1), addDays(day, -1));
  const current = await make("Today", day, day);
  const tomorrow = await make("Tomorrow", addDays(day, 1), addDays(day, 1));
  const later = await make("Later", addDays(day, 10), addDays(day, 20));
  const icebox = await make("Icebox");
  const backlog = await make("Backlog");
  expect(
    [lastYear, yesterday, current, tomorrow, later, icebox, backlog].map((c) => [c.name, c.status]),
    `the cycles' statuses on Shanghai's ${day}`
  ).toEqual([
    ["Last year", "completed"],
    ["Yesterday", "completed"],
    ["Today", "current"],
    ["Tomorrow", "upcoming"],
    ["Later", "upcoming"],
    ["Icebox", "draft"],
    ["Backlog", "draft"],
  ]);

  // The admin's browser keeps another day than Web's: by its own day, today's cycle would be upcoming or completed.
  const admin = await anotherBrowser(browser, nerve.baseURL, tokens, pagoPago);
  const { page } = admin;
  const watch = await watchPage(page);
  await page.goto(cyclesPath(slug, web.id));
  expect(
    await page.evaluate(() =>
      new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date())
    ),
    `the browser's own day in ${pagoPago}`
  ).toBe(dayAt(new Date(), pagoPago));

  // The card of the cycle in progress holds Today's; "Upcoming cycle", open, Tomorrow and Later by their first days,
  // then the drafts by name; "Completed cycle", closed, opens on Yesterday and Last year, in nerve's order.
  await expect.poll(() => linkedCycles(cycleSection(page, "Active cycle"))).toEqual([current.id]);
  await expect
    .poll(() => linkedCycles(cycleSection(page, "Upcoming cycle")))
    .toEqual([tomorrow.id, later.id, backlog.id, icebox.id]);
  const completed = sectionToggle(page, "Completed cycle");
  await expect(completed).toHaveAttribute("aria-expanded", "false");
  expect(await linkedCycles(cycleSection(page, "Completed cycle"))).toEqual([]);
  await completed.click();
  await expect(completed).toHaveAttribute("aria-expanded", "true");
  await expect.poll(() => linkedCycles(cycleSection(page, "Completed cycle"))).toEqual([yesterday.id, lastYear.id]);

  // Each row shows its days as Web's calendar has them, whatever the browser's day and zone.
  await Promise.all(
    [yesterday, current, tomorrow, later, lastYear].map(async (cycle) =>
      expect(cycleRow(page, cycle.id, cycle.name), cycle.name).toContainText(
        shownDays(cycle.start_date ?? "", cycle.end_date ?? "")
      )
    )
  );
  expect(
    dayAt(new Date(Date.now() + offset * 1000), shanghai),
    "Shanghai's day on nerve's clock, unchanged while the list was read"
  ).toBe(day);
  expect([watch.apiFailures, watch.oldApiRequests, watch.pageErrors]).toEqual([[], [], []]);
  await expectQuietConsole(page, watch);
  await admin.close();
});
