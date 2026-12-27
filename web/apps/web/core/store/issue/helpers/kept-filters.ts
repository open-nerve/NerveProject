/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { isEmpty } from "lodash-es";
import { ISSUE_DISPLAY_PROPERTIES_KEYS, type EIssueFilterType } from "@nerve/constants";
import { siteStorage } from "@nerve/hooks";
import type {
  EIssuesStoreType,
  IIssueDisplayFilterOptions,
  IIssueDisplayProperties,
  IIssueFilters,
  IIssueFiltersResponse,
  TIssueKanbanFilters,
  TIssueOrderByOptions,
} from "@nerve/types";
import { isGrouping, isLayout, isOrderWord } from "@/lib/issue-list/display-words";

const strings = (value: unknown): string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string") ? value : [];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
/** The orders that neither page kept here gives: its rows are never ordered by the name of a cycle or a module. */
const NOT_KEPT: ReadonlySet<TIssueOrderByOptions> = new Set([
  "cycle_name",
  "-cycle_name",
  "module_name",
  "-module_name",
]);
function localDisplayFilters(value: unknown): IIssueDisplayFilterOptions {
  if (!isRecord(value)) return {};
  const result: IIssueDisplayFilterOptions = {};
  if (isLayout(value.layout)) result.layout = value.layout;
  if (isOrderWord(value.order_by) && !NOT_KEPT.has(value.order_by)) result.order_by = value.order_by;
  for (const field of ["group_by", "sub_group_by"] as const) {
    const group = value[field];
    if (group === null || isGrouping(group)) result[field] = group;
  }
  for (const field of ["show_empty_groups", "sub_issue"] as const)
    if (typeof value[field] === "boolean") result[field] = value[field];
  if (isRecord(value.calendar)) {
    result.calendar = {};
    if (value.calendar.layout === "month" || value.calendar.layout === "week")
      result.calendar.layout = value.calendar.layout;
    if (typeof value.calendar.show_weekends === "boolean") result.calendar.show_weekends = value.calendar.show_weekends;
  }
  return result;
}
function localDisplayProperties(value: unknown): IIssueDisplayProperties {
  if (!isRecord(value)) return {};
  const result: IIssueDisplayProperties = {};
  for (const field of ISSUE_DISPLAY_PROPERTIES_KEYS)
    if (typeof value[field] === "boolean") result[field] = value[field];
  return result;
}

type KeptFilters = Partial<IIssueFiltersResponse & { kanban_filters: TIssueKanbanFilters }>;
/** Whose they are: a person's, of a page of its kind in a workspace. */
type Owner = Readonly<{ type: EIssuesStoreType; slug: string; id: string; userID: string | undefined }>;
/** An entry as the browser has it; one of an earlier version has the filters under richFilters. */
type Entry = {
  key: EIssuesStoreType;
  workspaceSlug: string;
  viewId: string | undefined;
  userId: string | undefined;
  filters: KeptFilters & { richFilters?: IIssueFiltersResponse["rich_filters"] };
};
const KEPT = "issue_local_filters";

function entries(): Entry[] {
  try {
    const parsed: unknown = JSON.parse(siteStorage.getItem(KEPT) || "[]");
    return Array.isArray(parsed)
      ? parsed.filter((entry): entry is Entry => isRecord(entry) && isRecord(entry.filters))
      : [];
  } catch {
    return [];
  }
}
const entryOf = (all: Entry[], { type, slug, id, userID }: Owner) =>
  all.find(
    (entry) => entry.key === type && entry.workspaceSlug === slug && entry.viewId === id && entry.userId === userID
  );
/** Renames what an earlier version kept; whether there was any. */
function renamed(entry: Entry): boolean {
  if (!("richFilters" in entry.filters)) return false;
  const { richFilters, ...rest } = entry.filters;
  entry.filters = { ...rest, rich_filters: rest.rich_filters ?? richFilters };
  return true;
}

/** The filters and the display of the list pages that are kept in the browser, whole or, a board's collapse, in part. */
export const keptFilters = {
  get(owner: Owner): KeptFilters | undefined {
    if (!owner.userID) return undefined;
    const all = entries();
    const entry = entryOf(all, owner);
    if (!entry) return undefined;
    if (renamed(entry)) siteStorage.setItem(KEPT, JSON.stringify(all));
    const { display_filters, display_properties, kanban_filters: kanban, ...rest } = entry.filters;
    return {
      ...rest,
      display_filters: localDisplayFilters(display_filters),
      display_properties: localDisplayProperties(display_properties),
      ...(kanban
        ? { kanban_filters: { group_by: strings(kanban.group_by), sub_group_by: strings(kanban.sub_group_by) } }
        : {}),
    };
  },
  set(owner: Owner, part: EIssueFilterType, value: KeptFilters[EIssueFilterType]): void {
    if (!owner.userID) return;
    const all = entries();
    let entry = entryOf(all, owner);
    if (!entry) {
      entry = { key: owner.type, workspaceSlug: owner.slug, viewId: owner.id, userId: owner.userID, filters: {} };
      all.push(entry);
    }
    renamed(entry);
    entry.filters = { ...entry.filters, [part]: value };
    siteStorage.setItem(KEPT, JSON.stringify(all));
  },
};

/** A page's filters as its readers have them, a part that is empty none. */
export const shownFilters = (filters: IIssueFilters): IIssueFilters => ({
  richFilters: isEmpty(filters.richFilters) ? {} : filters.richFilters,
  displayFilters: isEmpty(filters.displayFilters) ? undefined : filters.displayFilters,
  displayProperties: isEmpty(filters.displayProperties) ? undefined : filters.displayProperties,
  kanbanFilters: isEmpty(filters.kanbanFilters) ? undefined : filters.kanbanFilters,
});
