/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, it } from "vitest";
import type { View } from "@nerve/api-client";
import { projectOf } from "@/store/project/fake-projects";
import { viewOf } from "@/store/views/fake-views";
import {
  FIRST_CHOICES,
  NO_VIEW_FILTERS,
  type ViewListFilters,
  viewFiltersApplied,
  viewsShown,
} from "./view-list-order";

// A project's views list filtered to the caller's favorites alone (M7/P7 spec 2.6, R17): its favorites filter keeps the
// views he favors (favored, the page's answer from his favorites), with the list's search and its other filters; off,
// it keeps them all, favored or not. Whether the list is filtered (viewFiltersApplied), which the page and its filters
// applied read alike (re-98 I3): an owner, a date, or the favorites filter alone.

const web = projectOf("WEB", "id-acme");
const bugs = viewOf(web, "Bugs", "u-me", { updated_at: "2026-11-03T09:00:00Z" });
const board = viewOf(web, "Board", "u-ann", { updated_at: "2026-11-05T09:00:00Z" });
const triage = viewOf(web, "Triage", "u-ann", { updated_at: "2026-11-04T09:00:00Z" });
const listed = [bugs, board, triage];
/** The caller favors Bugs and Board. */
const favored = (viewId: string) => [bugs.id, board.id].includes(viewId);

const shown = (filters: Partial<ViewListFilters>, search = "") =>
  viewsShown(
    listed,
    { ...FIRST_CHOICES, search, filters: { ...NO_VIEW_FILTERS, ...filters } },
    favored,
    new Date()
  ).map((view: View) => view.name);

describe("viewsShown, the favorites filter", () => {
  it("keeps the views the caller favors alone, in the order chosen", () => {
    expect(shown({ favorites: true })).toEqual(["Board", "Bugs"]);
  });

  it("keeps every view, favored or not, while it is off", () => {
    expect(shown({ favorites: false })).toEqual(["Board", "Triage", "Bugs"]);
  });

  it("keeps the favorites the list's other filters and its search keep", () => {
    expect(shown({ favorites: true, owned_by: ["u-ann"] })).toEqual(["Board"]);
    expect(shown({ favorites: true }, "bug")).toEqual(["Bugs"]);
    expect(shown({ favorites: true }, "triage")).toEqual([]);
  });
});

describe("viewFiltersApplied", () => {
  it.each<[string, Partial<ViewListFilters>, boolean]>([
    ["none", {}, false],
    ["an owner", { owned_by: ["u-ann"] }, true],
    ["a date", { created_at: ["1_weeks;before;fromnow"] }, true],
    ["the favorites filter alone", { favorites: true }, true],
    ["the favorites filter with an owner", { favorites: true, owned_by: ["u-ann"] }, true],
  ])("says whether the list is filtered: %s", (_, filters, applied) => {
    expect(viewFiltersApplied({ ...NO_VIEW_FILTERS, ...filters })).toBe(applied);
  });
});
