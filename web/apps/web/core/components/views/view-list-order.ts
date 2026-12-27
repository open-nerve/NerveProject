/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// nerve imports
import type { View } from "@nerve/api-client";
import type { TViewFiltersSortBy, TViewFiltersSortKey } from "@nerve/types";
import { compareNames, satisfiesDateFilter } from "@nerve/utils";

/**
 * The filters of a project's views list (P6a spec 2.3): its views' owners, and their dates of creation; and whether it
 * shows the caller's favorites alone (M7/P7 spec 2.6).
 */
export type ViewListFilters = {
  /** The owners whose views the list shows (owned_by_id); none: everyone's. */
  owned_by: string[];
  /** The dates of creation, each a date filter (satisfiesDateFilter) that a view's creation passes; none: any. */
  created_at: string[];
  /** Whether the list shows the views the caller favors alone. */
  favorites: boolean;
};

/** The filters of the list that hold values: its owners, its dates of creation. */
export type ViewListValuesKey = Exclude<keyof ViewListFilters, "favorites">;

/** What the person chose of a project's views list: its search, its filters and its order. */
export type ViewListChoices = {
  /** The text the names of the views shown hold, whatever its case. */
  search: string;
  filters: ViewListFilters;
  /** What the list is ordered by, and which way. */
  sortKey: TViewFiltersSortKey;
  sortBy: TViewFiltersSortBy;
};

/** No filter of the list. */
export const NO_VIEW_FILTERS: ViewListFilters = { owned_by: [], created_at: [], favorites: false };

/** A project's views list as its page opens: no search, no filter, the last changed first. */
export const FIRST_CHOICES: ViewListChoices = {
  search: "",
  filters: NO_VIEW_FILTERS,
  sortKey: "updated_at",
  sortBy: "desc",
};

/** What the list orders a view by, for each order. */
const ORDER_OF: Record<TViewFiltersSortKey, (a: View, b: View) => number> = {
  name: (a, b) => compareNames(a.name, b.name),
  created_at: (a, b) => Date.parse(a.created_at) - Date.parse(b.created_at),
  updated_at: (a, b) => Date.parse(a.updated_at) - Date.parse(b.updated_at),
};

/**
 * Whether the view passes the filters: owned by one of their owners, created as each of their dates says; its creation
 * is a moment, whose day is the browser's.
 */
function passes(view: View, filters: ViewListFilters, today: Date): boolean {
  const created = new Date(view.created_at);
  return (
    (filters.owned_by.length === 0 || filters.owned_by.includes(view.owned_by_id)) &&
    filters.created_at.every((date) => satisfiesDateFilter(created, date, today))
  );
}

/**
 * The project's views the list shows (P6a spec 2.3): those whose names hold the search, whatever its case, its spaces
 * around aside, and that pass the filters, the views the caller favors alone (favored) while its favorites filter is on
 * (M7/P7 spec 2.6), on the day of the moment today, in the order chosen; views the order does not tell apart keep nerve's
 * order (the newest first).
 */
export function viewsShown(
  views: View[],
  choices: ViewListChoices,
  favored: (viewId: string) => boolean,
  today: Date
): View[] {
  const searched = choices.search.trim().toLowerCase();
  const shown = views.filter(
    (view) =>
      view.name.toLowerCase().includes(searched) &&
      passes(view, choices.filters, today) &&
      (!choices.filters.favorites || favored(view.id))
  );
  const compare = ORDER_OF[choices.sortKey];
  return shown.toSorted((a, b) => (choices.sortBy === "desc" ? compare(b, a) : compare(a, b)));
}

/**
 * Whether the list is filtered (M7/P7 spec 2.6, re-98 I3): by an owner, by a date, or to the caller's favorites alone;
 * the page and the filters applied above the list read it alike.
 */
export const viewFiltersApplied = (filters: ViewListFilters): boolean =>
  filters.owned_by.length > 0 || filters.created_at.length > 0 || filters.favorites;
