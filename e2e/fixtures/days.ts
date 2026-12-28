import type { Page } from "@playwright/test";

// Calendar days, as nerve, the browser and a time zone count them.

/**
 * The calendar day, YYYY-MM-DD in UTC, days after today (before it when negative): a cycle from some days ago to some
 * days ahead is in progress, whatever day the story runs.
 */
export function dayFromToday(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

/** The calendar day, YYYY-MM-DD in UTC, days after at, a time nerve wrote: days by nerve's clock, not the story's. */
export function nerveDay(at: string, days: number): string {
  return new Date(Date.parse(at) + days * 86_400_000).toISOString().slice(0, 10);
}

/** The moment at as the clocks of the time zone zone show it: its year, month, day, hour and minute, as if in UTC. */
function wallOf(at: number, zone: string): number {
  const shown = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
  }).formatToParts(at);
  const part = (type: Intl.DateTimeFormatPartTypes) => Number(shown.find((each) => each.type === type)?.value);
  return Date.UTC(part("year"), part("month") - 1, part("day"), part("hour"), part("minute"));
}

/** The calendar day, YYYY-MM-DD, days after today in the time zone zone (before it when negative). */
export function zonedDay(days: number, zone: string): string {
  const today = new Date(wallOf(Date.now(), zone));
  return new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + days))
    .toISOString()
    .slice(0, 10);
}

/** The moment (ISO) of the day, YYYY-MM-DD, at time, HH:MM of 24 hours, on the clocks of the time zone zone. */
export function zonedMoment(day: string, time: string, zone: string): string {
  const [year = 0, month = 1, date = 1] = day.split("-").map(Number);
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  const wall = Date.UTC(year, month - 1, date, hours, minutes);
  // the zone's offset at a first guess of the moment, then at the moment it gives (a change of the clocks between)
  const guess = wall - (wallOf(wall, zone) - wall);
  return new Date(wall - (wallOf(guess, zone) - guess)).toISOString();
}

/**
 * The calendar day, YYYY-MM-DD, days after the one the browser's clock shows (before it when negative), in the browser's
 * time zone (the story's timezoneId), asked of the browser as the story is about to act: the page's today then, not the
 * test process's, which a story reads seconds before the page does (zonedDay), across a midnight of the zone at times.
 */
export function browserDay(page: Page, days: number): Promise<string> {
  return page.evaluate((after) => {
    const now = new Date();
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + after);
    return [day.getFullYear(), day.getMonth() + 1, day.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
  }, days);
}
