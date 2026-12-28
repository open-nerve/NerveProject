/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Issue, ProjectIssueFilters, ViewFilters } from "@nerve/api-client";
import type { ListContext } from "./paged-groups";

/** Whether a list has a work item; undefined where the work item's fields do not tell. */
export type Membership = boolean | undefined;

/** A list page's filters in nerve's words: the project page's, and a workspace's projects (M7/P6b spec 2.4). */
export type ListPageFilters = ProjectIssueFilters & Pick<ViewFilters, "project_id">;
export type FilterWord = keyof ListPageFilters;

type Word = {
  /** Whether nerve takes the value for the word. */
  takes: (value: string) => boolean;
  /** Whether the work item is one of those that the values, one at least, ask for, as nerve's list decides it. */
  matches: (issue: Issue, values: readonly string[], context: ListContext) => Membership;
};

const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
export const isId = (value: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
export function isDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return year >= 1 && month >= 1 && month <= 12 && day >= 1 && day <= DAYS[month - 1] + (leap && month === 2 ? 1 : 0);
}
/** A day, days as from..to with either end left out for no bound, or none for no date. */
export function isDateCondition(value: string): boolean {
  if (value === "none" || isDay(value)) return true;
  const bounds = value.split("..");
  if (bounds.length !== 2) return false;
  const [from, to] = bounds;
  return Boolean(from || to) && (!from || isDay(from)) && (!to || isDay(to)) && (!from || !to || from <= to);
}
function meetsDate(condition: string, date: string | null): boolean {
  if (condition === "none") return date === null;
  if (date === null) return false;
  if (!condition.includes("..")) return date === condition;
  const [from, to] = condition.split("..");
  return (!from || date >= from) && (!to || date <= to);
}

/** A word whose values are alternatives, of which the work item has one: what it has, none for nothing, me the caller. */
const oneOf = (takes: Word["takes"], held: (issue: Issue) => readonly string[]): Word => ({
  takes,
  matches: (issue, values, { currentUserID }) => {
    const has = held(issue);
    return values.some((value) => has.includes(value === "me" ? currentUserID : value));
  },
});
/** A word whose values are conditions on a date, each of which holds. */
const everyDate = (date: (issue: Issue) => string | null): Word => ({
  takes: isDateCondition,
  matches: (issue, values) => values.every((condition) => meetsDate(condition, date(issue))),
});
/** A word of what nerve keeps apart from the work item, whose fields say nothing of it. */
const untold = (takes: Word["takes"]): Word => ({ takes, matches: () => undefined });

const among =
  (...values: string[]) =>
  (value: string) =>
    values.includes(value);
const orNone = (ids: readonly string[]) => (ids.length ? ids : ["none"]);
const idOrMe = (value: string) => value === "me" || isId(value);

/**
 * Every word that a work item list is filtered by, in the order the filters are written: the values it takes, and
 * which work items they ask for. The list engine tells by it whether a list still has a work item once nerve confirmed
 * a change of it (issue-membership.ts), which the server's own queries decide for a read (list_issues.sql and those
 * beside it): a word that nerve's lists come to take is one here, or this does not compile.
 */
export const FILTER_WORDS: Record<FilterWord, Word> = {
  state_id: oneOf(isId, (issue) => [issue.state_id]),
  state_group: {
    takes: among("backlog", "unstarted", "started", "completed", "cancelled"),
    matches: (issue, values, { catalog }) => {
      const state = catalog.states.get(issue.state_id);
      return state && values.includes(state.group);
    },
  },
  priority: oneOf(among("urgent", "high", "medium", "low", "none"), (issue) => [issue.priority]),
  label_id: oneOf(
    (value) => value === "none" || isId(value),
    (issue) => orNone(issue.label_ids)
  ),
  assignee_id: oneOf(
    (value) => value === "none" || idOrMe(value),
    (issue) => orNone(issue.assignee_ids)
  ),
  created_by_id: oneOf(idOrMe, (issue) => (issue.created_by_id ? [issue.created_by_id] : [])),
  mention_id: untold(idOrMe),
  subscriber_id: untold(idOrMe),
  start_date: everyDate((issue) => issue.start_date),
  target_date: everyDate((issue) => issue.target_date),
  cycle_id: oneOf(
    (value) => value === "none" || isId(value),
    (issue) => [issue.cycle_id ?? "none"]
  ),
  module_id: oneOf(
    (value) => value === "none" || isId(value),
    (issue) => orNone(issue.module_ids)
  ),
  project_id: oneOf(isId, (issue) => [issue.project_id]),
};

/** The words, in the table's order. */
export const filterWords = Object.keys(FILTER_WORDS) as FilterWord[];
