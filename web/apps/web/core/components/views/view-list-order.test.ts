/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { View } from "@nerve/api-client";
import { projectOf } from "@/store/project/fake-projects";
import { viewOf } from "@/store/views/fake-views";
import {
  FIRST_CHOICES,
  NO_VIEW_FILTERS,
  type ViewListChoices,
  type ViewListFilters,
  viewsShown,
} from "./view-list-order";

// The views a project's views list shows (P6a spec 2.3): those of its views whose names hold the search, whatever its
// case, and that pass the filters, by their owners and the dates of their creation, in the order chosen; views the
// order does not tell apart keep nerve's order. Today is 2026-11-24.

const web = projectOf("WEB", "w-acme");
// nerve's order: the newest first
const bugs = viewOf(web, "Bugs", "u-ann", { created_at: "2026-11-20T09:00:00Z", updated_at: "2026-11-21T09:00:00Z" });
const alpha = viewOf(web, "alpha", "u-bob", { created_at: "2026-11-10T09:00:00Z", updated_at: "2026-11-23T09:00:00Z" });
const old = viewOf(web, "Old bugs", "u-ann", {
  created_at: "2026-10-01T09:00:00Z",
  updated_at: "2026-10-01T09:00:00Z",
});
const listed = [bugs, alpha, old];

/** The names of the views shown as chosen, the favorites filter off (view-list-order-favorites.test.ts has it on). */
type Chosen = Partial<Omit<ViewListChoices, "filters">> & { filters?: Omit<ViewListFilters, "favorites"> };
const shown = ({ filters, ...choices }: Chosen) =>
  viewsShown(
    listed,
    { ...FIRST_CHOICES, ...choices, filters: { ...NO_VIEW_FILTERS, ...filters } },
    () => false,
    new Date()
  ).map((view: View) => view.name);

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-11-24T12:00:00Z") });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("viewsShown", () => {
  it("shows every view as the page opens, the last changed first", () => {
    expect(shown({})).toEqual(["alpha", "Bugs", "Old bugs"]);
  });

  it("shows the views whose names hold the search, whatever its case, its spaces around aside", () => {
    expect(shown({ search: "BUG" })).toEqual(["Bugs", "Old bugs"]);
    expect(shown({ search: " old " })).toEqual(["Old bugs"]);
    expect(shown({ search: "release" })).toEqual([]);
  });

  it("shows the views of the owners filtered by, and those created as each date filter says", () => {
    expect(shown({ filters: { owned_by: ["u-bob"], created_at: [] } })).toEqual(["alpha"]);
    expect(shown({ filters: { owned_by: ["u-bob", "u-ann"], created_at: [] } })).toEqual(["alpha", "Bugs", "Old bugs"]);
    // created over a week ago; and, too, over a month ago
    expect(shown({ filters: { owned_by: [], created_at: ["1_weeks;before;fromnow"] } })).toEqual(["alpha", "Old bugs"]);
    expect(
      shown({ filters: { owned_by: [], created_at: ["1_weeks;before;fromnow", "1_months;before;fromnow"] } })
    ).toEqual(["Old bugs"]);
    expect(shown({ filters: { owned_by: ["u-bob"], created_at: ["1_months;before;fromnow"] } })).toEqual([]);
  });

  // A creation is a moment, and UTC's day of it is not the browser's in the small hours of Shanghai (here the 20th's) nor
  // in the evening of Los Angeles (the 18th's).
  describe.each([
    { zone: "Asia/Shanghai", created_at: "2026-11-19T17:30:00Z", day: 20 },
    { zone: "UTC", created_at: "2026-11-19T17:30:00Z", day: 19 },
    { zone: "America/Los_Angeles", created_at: "2026-11-19T03:30:00Z", day: 18 },
  ])("in $zone, of a view created at $created_at", ({ zone, created_at, day }) => {
    beforeEach(() => void vi.stubEnv("TZ", zone));
    afterEach(() => void vi.unstubAllEnvs());
    const passes = (filter: string) =>
      viewsShown(
        [viewOf(web, "Night", "u-ann", { created_at })],
        { ...FIRST_CHOICES, filters: { ...NO_VIEW_FILTERS, created_at: [filter] } },
        () => false,
        new Date()
      ).length === 1;

    it("reads the browser's day, the custom day itself included, after it and before it", () => {
      const passed = [day - 1, day, day + 1].flatMap((custom) =>
        [`2026-11-${custom};after`, `2026-11-${custom};before`].filter(passes)
      );
      expect(passed).toEqual([
        `2026-11-${day - 1};after`,
        `2026-11-${day};after`,
        `2026-11-${day};before`,
        `2026-11-${day + 1};before`,
      ]);
    });

    it("counts a week ago in the browser's days", () => {
      vi.setSystemTime(new Date(2026, 10, day + 6, 23, 30));
      expect(passes("1_weeks;before;fromnow")).toBe(false);
      vi.setSystemTime(new Date(2026, 10, day + 7, 0, 30));
      expect(passes("1_weeks;before;fromnow")).toBe(true);
    });
  });

  it.each([
    { sortKey: "name", sortBy: "asc", names: ["alpha", "Bugs", "Old bugs"] },
    { sortKey: "name", sortBy: "desc", names: ["Old bugs", "Bugs", "alpha"] },
    { sortKey: "created_at", sortBy: "asc", names: ["Old bugs", "alpha", "Bugs"] },
    { sortKey: "created_at", sortBy: "desc", names: ["Bugs", "alpha", "Old bugs"] },
    { sortKey: "updated_at", sortBy: "asc", names: ["Old bugs", "Bugs", "alpha"] },
  ] as const)("orders the views by $sortKey, $sortBy", ({ sortKey, sortBy, names }) => {
    expect(shown({ sortKey, sortBy })).toEqual(names);
  });

  it("orders the names by the numbers in them, as the modules' list does", () => {
    const views = ["View 10", "view 2", "View 9"].map((name) => viewOf(web, name, "u-ann"));
    const ordered = (sortBy: "asc" | "desc") =>
      viewsShown(views, { ...FIRST_CHOICES, sortKey: "name", sortBy }, () => false, new Date()).map(({ name }) => name);
    expect(ordered("asc")).toEqual(["view 2", "View 9", "View 10"]);
    expect(ordered("desc")).toEqual(["View 10", "View 9", "view 2"]);
  });

  it("keeps nerve's order of the views the order does not tell apart", () => {
    const same = { updated_at: "2026-11-01T09:00:00Z" };
    const views = [viewOf(web, "B", "u-ann", same), viewOf(web, "A", "u-ann", same), viewOf(web, "C", "u-ann", same)];
    expect(viewsShown(views, FIRST_CHOICES, () => false, new Date()).map(({ name }) => name)).toEqual(["B", "A", "C"]);
  });
});
