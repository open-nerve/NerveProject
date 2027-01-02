/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  calculateTimeAgo,
  findHowManyDaysLeft,
  formatDateRange,
  formatMonthRange,
  getDate,
  parseDateFilter,
  renderFormattedDate,
  renderFormattedDateWithoutYear,
  renderFormattedPayloadDate,
  renderFormattedTime,
  renderLocalTime,
  renderZonedDayTime,
  renderLongDate,
  renderMonth,
  renderMoment,
  renderMonthName,
  renderMonthStart,
  renderWeekdayName,
} from "./datetime";

const ZONES = ["Asia/Shanghai", "UTC", "America/Los_Angeles"];
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

it("uses one zone for the weekday, calendar date and 24-hour clock, defaulting to the browser zone", () => {
  vi.stubEnv("TZ", "UTC");
  const moment = new Date("2026-10-14T16:05:00Z");
  expect(renderZonedDayTime(moment, "en", "Asia/Shanghai")).toEqual({
    day: "Thursday, Oct 15",
    time: "00:05",
    hour: 0,
  });
  expect(renderZonedDayTime(moment, "zh-CN", "Asia/Shanghai")).toEqual({
    day: "10月15日星期四",
    time: "00:05",
    hour: 0,
  });
  expect(renderZonedDayTime(moment, "en", "")).toEqual({ day: "Wednesday, Oct 14", time: "16:05", hour: 16 });
});

it("uses the requested locale for the local clock while preserving the fixed 24-hour display", () => {
  const moment = new Date(2026, 0, 1, 23, 30);
  expect(renderLocalTime(moment, "en").replace(/\s/g, " ")).toBe("11:30 PM");
  expect(renderLocalTime(moment, "zh-CN")).toBe("23:30");
  expect(renderFormattedTime(moment)).toBe("23:30");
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
  expect([renderFormattedDate(moment, "en"), renderFormattedTime(moment)]).toEqual([date, time]);
  expect(renderFormattedDate(new Date(moment), "en")).toBe(date);
  expect(renderFormattedDateWithoutYear(moment, "en")).toBe(date.slice(0, 6));
  expect(renderFormattedPayloadDate(moment)).toBe(day);
});

it.each(ZONES)("reads a calendar day as that day in %s", (zone) => {
  vi.stubEnv("TZ", zone);
  expect(getDate("2026-12-24")).toEqual(new Date(2026, 11, 24));
  expect(renderFormattedDate("2026-12-24", "en")).toBe("Dec 24, 2026");
  expect(renderFormattedDateWithoutYear("2026-12-24", "en")).toBe("Dec 24");
  expect(renderFormattedPayloadDate("2026-12-24")).toBe("2026-12-24");
});

it.each([null, undefined, "", "none"])("shows no date for %j", (text) => {
  expect([renderFormattedDate(text, "en"), renderFormattedPayloadDate(text)]).toEqual([undefined, undefined]);
});

// What each of the page's languages writes; the English is what it has always been.
describe("a date in the page's language", () => {
  const day = (text: string) => getDate(text)!;

  it.each([
    ["en", "Dec 04, 2026", "Dec 04", "4 December, 2026"],
    ["zh-CN", "2026年12月4日", "12月4日", "2026年12月4日"],
  ])("writes a day, with its year, without, and as a heading, in %s", (language, withYear, withoutYear, heading) => {
    expect(renderLongDate(day("2026-12-04"), language)).toBe(heading);
    expect(renderFormattedDate("2026-12-04", language)).toBe(withYear);
    expect(renderFormattedDateWithoutYear("2026-12-04", language)).toBe(withoutYear);
  });

  it.each([
    ["en", ["Nov 04 - 28, 2026", "Nov 04 - Dec 06, 2026", "Dec 28, 2026 - Jan 04, 2027", "Nov 04, 2026"]],
    ["zh-CN", ["2026年11月4日 - 28日", "2026年11月4日 - 12月6日", "2026年12月28日 - 2027年1月4日", "2026年11月4日"]],
  ])("writes a range, what its two days share said once, in %s", (language, [month, year, apart, alone]) => {
    expect(formatDateRange(day("2026-11-04"), day("2026-11-28"), language)).toBe(month);
    expect(formatDateRange(day("2026-11-04"), day("2026-12-06"), language)).toBe(year);
    expect(formatDateRange(day("2026-12-28"), day("2027-01-04"), language)).toBe(apart);
    expect(formatDateRange(day("2026-11-04"), null, language)).toBe(alone);
    expect(formatDateRange(undefined, day("2026-11-04"), language)).toBe(alone);
    expect(formatDateRange(null, null, language)).toBe("");
  });

  it.each([
    ["en", ["December 2026", "Nov - Dec 2026", "Dec 2026 - Jan 2027"]],
    ["zh-CN", ["2026年12月", "2026年11月 - 12月", "2026年12月 - 2027年1月"]],
  ])("writes a month, and the months of a week, in %s", (language, [month, year, apart]) => {
    expect(renderMonth(day("2026-12-24"), language)).toBe(month);
    expect(formatMonthRange(day("2026-12-06"), day("2026-12-12"), language)).toBe(month);
    expect(formatMonthRange(day("2026-11-29"), day("2026-12-05"), language)).toBe(year);
    expect(formatMonthRange(day("2026-12-27"), day("2027-01-02"), language)).toBe(apart);
  });

  it("writes a moment in Chinese by its day and time, and in English as the browser does", () => {
    const moment = new Date(2026, 11, 27, 19, 30);
    expect(renderMoment(moment.toISOString(), "zh-CN")).toBe("2026年12月27日 19:30");
    expect(renderMoment(moment.toISOString(), "en")).toBe(moment.toLocaleString());
    expect(renderMoment("", "en")).toBe("");
  });

  it.each([
    ["en", "Dec 1"],
    ["zh-CN", "12月1日"],
  ])("marks the first day of a month in %s", (language, said) => {
    expect(renderMonthStart(day("2026-12-01"), language)).toBe(said);
  });

  it.each([
    ["en", "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec", "Sun Mon Tue Wed Thu Fri Sat"],
    ["zh-CN", "1月 2月 3月 4月 5月 6月 7月 8月 9月 10月 11月 12月", "周日 周一 周二 周三 周四 周五 周六"],
  ])("names the months from January and the days from Sunday, in %s", (language, months, days) => {
    expect(Array.from({ length: 12 }, (_, month) => renderMonthName(month, language)).join(" ")).toBe(months);
    expect(Array.from({ length: 7 }, (_, weekday) => renderWeekdayName(weekday, language)).join(" ")).toBe(days);
  });

  it.each([
    ["en", ["less than a minute ago", "about 1 hour ago", "3 days ago"]],
    ["zh-CN", ["不到 1 分钟前", "大约 1 小时前", "3 天前"]],
  ])("says how long ago a moment was, in %s", (language, said) => {
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 24, 12) });
    const moments = ["2026-12-24T11:59:50Z", "2026-12-24T11:00:00Z", "2026-12-21T12:00:00Z"];
    expect(moments.map((at) => calculateTimeAgo(at, language))).toEqual(said);
    expect(calculateTimeAgo(null, language)).toBe("");
  });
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
