/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { describe, expect, it } from "vitest";
import { EStartOfTheWeek } from "@nerve/types";
import { generateCalendarData, getOrderedDays } from "./calendar";

const { SUNDAY, MONDAY, SATURDAY } = EStartOfTheWeek;

/** The weeks of a month, each by its first day and its last, and how many of its days are the month's. */
function weeksOf(year: number, month: number, startOfWeek?: EStartOfTheWeek) {
  const weeks = generateCalendarData(null, new Date(year, month - 1, 15), startOfWeek)[`y-${year}`]?.[`m-${month - 1}`];
  return Object.values(weeks ?? {}).map((week) => {
    const days = Object.keys(week);
    expect(days).toHaveLength(7);
    return `${days[0]} ${days[6]} ${Object.values(week).filter((day) => day.is_current_month).length}`;
  });
}

describe("generateCalendarData", () => {
  // December 2026 begins on a Tuesday
  it("fills the first week and the last with the days of the months beside it", () => {
    expect(weeksOf(2026, 12)).toEqual([
      "2026-11-29 2026-12-05 5",
      "2026-12-06 2026-12-12 7",
      "2026-12-13 2026-12-19 7",
      "2026-12-20 2026-12-26 7",
      "2026-12-27 2027-01-02 5",
    ]);
  });

  it.each([
    { start: SUNDAY, name: "Sunday", first: "2026-11-01 2026-11-07 7", weeks: 5 },
    { start: MONDAY, name: "Monday", first: "2026-10-26 2026-11-01 1", weeks: 6 },
    { start: SATURDAY, name: "Saturday", first: "2026-10-31 2026-11-06 6", weeks: 5 },
  ])("begins each week on $name, with as many weeks as the month then takes", ({ start, first, weeks }) => {
    // November 2026 begins on a Sunday
    const month = weeksOf(2026, 11, start);
    expect(month[0]).toBe(first);
    expect(month).toHaveLength(weeks);
  });

  it("has no empty week in a month of four", () => {
    // February 2026: 28 days, from a Sunday
    expect(weeksOf(2026, 2)).toHaveLength(4);
  });

  it("adds a month to those held, and makes one held anew", () => {
    const held = generateCalendarData(null, new Date(2026, 11, 1), SUNDAY);
    const grown = generateCalendarData(held, new Date(2027, 0, 1), SUNDAY);
    expect(Object.entries(grown).map(([year, months]) => [year, Object.keys(months)])).toEqual([
      ["y-2026", ["m-11"]],
      ["y-2027", ["m-0"]],
    ]);
    generateCalendarData(grown, new Date(2026, 11, 1), MONDAY);
    expect(Object.keys(Object.values(grown["y-2026"]!["m-11"]!)[0]!)[0]).toBe("2026-11-30");
    expect(Object.keys(grown["y-2027"]!)).toEqual(["m-0"]);
  });
});

describe("getOrderedDays", () => {
  const week = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  it.each([
    { start: undefined, order: "Sun Mon Tue Wed Thu Fri Sat" },
    { start: MONDAY, order: "Mon Tue Wed Thu Fri Sat Sun" },
    { start: SATURDAY, order: "Sat Sun Mon Tue Wed Thu Fri" },
  ])("puts the days from the one a week starts on: $order", ({ start, order }) => {
    expect(getOrderedDays(week, (day) => week.indexOf(day), start).join(" ")).toBe(order);
    expect(week[0]).toBe("Sun");
  });
});
