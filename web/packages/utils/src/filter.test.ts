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

  // each from the last moment of the day before its first to the last of today
  it.each([
    ["last_7_days", 7],
    ["last_30_days", 30],
  ])("counts today among the days of %s", (value, days) => {
    const today = new Date(2026, 10, 20, 9);
    const first = new Date(2026, 10, 20 - days + 1);
    const passes = (date: Date) => satisfiesDateFilter(date, `${value};custom;custom`, today);
    expect([new Date(first.getTime() - 1), first, new Date(2026, 10, 20, 23, 59)].map(passes)).toEqual([
      false,
      true,
      true,
    ]);
  });
});
