/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, it } from "vitest";
import { satisfiesDateFilter } from "./filter";

describe("satisfiesDateFilter", () => {
  // the 20th from its first moment to its last, in the browser's zone
  it.each([
    ["midnight", new Date(2026, 10, 20)],
    ["the afternoon", new Date(2026, 10, 20, 17, 30)],
    ["the last second", new Date(2026, 10, 20, 23, 59, 59)],
  ])("counts %s of a custom day as that day, after it and before it", (_, date) => {
    const passed = ["2026-11-19", "2026-11-20", "2026-11-21"].flatMap((day) =>
      [`${day};after`, `${day};before`].filter((filter) => satisfiesDateFilter(date, filter, new Date()))
    );
    expect(passed).toEqual(["2026-11-19;after", "2026-11-20;after", "2026-11-20;before", "2026-11-21;before"]);
  });

  // the last 7 days are 7, today among them
  it.each([
    ["today", 20, 20],
    ["yesterday", 19, 19],
    ["last_7_days", 14, 20],
    ["last_30_days", -9, 20],
  ])("counts the days of %s from the first moment of the first to the last of the last", (value, first, last) => {
    const passes = (date: Date) => satisfiesDateFilter(date, `${value};custom;custom`, new Date(2026, 10, 20, 9));
    const [start, end] = [new Date(2026, 10, first), new Date(2026, 10, last + 1)];
    expect([start, new Date(end.getTime() - 1)].map(passes)).toEqual([true, true]);
    expect([new Date(start.getTime() - 1), end].map(passes)).toEqual([false, false]);
  });
});
