/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  findHowManyDaysLeft,
  getDate,
  parseDateFilter,
  renderFormattedDate,
  renderFormattedDateWithoutYear,
  renderFormattedPayloadDate,
  renderFormattedTime,
} from "./datetime";

const ZONES = ["Asia/Shanghai", "UTC", "America/Los_Angeles"];
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

it.each(["0001-01-01", "0099-12-31", "0100-01-01", "2024-02-29", "9999-12-31"])(
  "keeps the calendar year and local day of the API date %s",
  (text) => {
    const date = getDate(text)!;
    const [year, month, day] = text.split("-").map(Number);
    expect([date.getFullYear(), date.getMonth() + 1, date.getDate(), date.getHours()]).toEqual([year, month, day, 0]);
    expect(renderFormattedPayloadDate(date)).toBe(text);
  }
);

it("parses an absolute sub-item filter as a local calendar day", () => {
  const { date, type } = parseDateFilter("2026-10-08;after");
  expect([date.getFullYear(), date.getMonth() + 1, date.getDate(), date.getHours()]).toEqual([2026, 10, 8, 0]);
  expect(type).toBe("after");
});

it("preserves an existing Date instance supplied by the calendar", () => {
  const date = new Date(2026, 9, 8, 12, 30);
  expect(getDate(date)).toBe(date);
});

// A moment as nerve writes it, in UTC, and what a clock on the wall says at it: its day is the zone's, not UTC's, in the
// small hours of Shanghai and from the afternoon on in Los Angeles.
it.each([
  { zone: "Asia/Shanghai", moment: "2026-12-23T15:59:59Z", day: "2026-12-23", date: "Dec 23, 2026", time: "23:59" },
  { zone: "Asia/Shanghai", moment: "2026-12-23T16:00:00Z", day: "2026-12-24", date: "Dec 24, 2026", time: "00:00" },
  {
    zone: "Asia/Shanghai",
    moment: "2026-12-23T23:30:00.123456Z",
    day: "2026-12-24",
    date: "Dec 24, 2026",
    time: "07:30",
  },
  { zone: "UTC", moment: "2026-12-23T23:30:00Z", day: "2026-12-23", date: "Dec 23, 2026", time: "23:30" },
  {
    zone: "America/Los_Angeles",
    moment: "2026-12-24T01:10:00Z",
    day: "2026-12-23",
    date: "Dec 23, 2026",
    time: "17:10",
  },
  {
    zone: "America/Los_Angeles",
    moment: "2026-12-24T07:59:59Z",
    day: "2026-12-23",
    date: "Dec 23, 2026",
    time: "23:59",
  },
  {
    zone: "America/Los_Angeles",
    moment: "2026-12-24T08:00:00Z",
    day: "2026-12-24",
    date: "Dec 24, 2026",
    time: "00:00",
  },
])("tells the moment $moment in $zone by one clock, its date and its time", ({ zone, moment, day, date, time }) => {
  vi.stubEnv("TZ", zone);
  expect(getDate(moment)).toEqual(new Date(moment));
  expect([renderFormattedDate(moment), renderFormattedTime(moment)]).toEqual([date, time]);
  expect(renderFormattedDate(new Date(moment))).toBe(date);
  expect(renderFormattedDateWithoutYear(moment)).toBe(date.slice(0, 6));
  expect(renderFormattedPayloadDate(moment)).toBe(day);
});

it.each(ZONES)("reads a calendar day as that day in %s", (zone) => {
  vi.stubEnv("TZ", zone);
  expect(getDate("2026-12-24")).toEqual(new Date(2026, 11, 24));
  expect(renderFormattedDate("2026-12-24")).toBe("Dec 24, 2026");
  expect(renderFormattedDateWithoutYear("2026-12-24")).toBe("Dec 24");
  expect(renderFormattedPayloadDate("2026-12-24")).toBe("2026-12-24");
});

it.each([null, undefined, "", "none"])("shows no date for %j", (text) => {
  expect([renderFormattedDate(text), renderFormattedPayloadDate(text)]).toEqual([undefined, undefined]);
});

/** nerve's text of a local time of December 2026. */
const moment = (day: number, hour = 0) => new Date(2026, 11, day, hour).toISOString();

describe.each(ZONES)("the days left, in %s", (zone) => {
  it.each([0, 12, 23])("count to the day of a moment from today, whatever the hour: at %i o'clock", (hour) => {
    vi.stubEnv("TZ", zone);
    vi.useFakeTimers({ now: new Date(2026, 11, 24, hour, 30) });
    expect([25, 26, 27].map((day) => findHowManyDaysLeft(moment(day), new Date()))).toEqual([1, 2, 3]);
    expect([25, 26, 27].map((day) => findHowManyDaysLeft(moment(day, 23), new Date()))).toEqual([1, 2, 3]);
    expect(findHowManyDaysLeft(new Date(2026, 11, 24, 23, 59), new Date())).toBe(0);
    expect(findHowManyDaysLeft("2026-12-26", new Date())).toBe(2);
  });
});

it.each([null, undefined, "", "none"])("counts no days left to %j", (text) => {
  expect(findHowManyDaysLeft(text, new Date())).toBeUndefined();
});
