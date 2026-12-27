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
});
