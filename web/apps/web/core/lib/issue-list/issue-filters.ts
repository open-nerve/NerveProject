/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Issue, IssueListGroupField, ProjectIssueFilters } from "@nerve/api-client";
import type {
  TSupportedOperators,
  TWorkItemFilterConditionData,
  TWorkItemFilterConditionKey,
  TWorkItemFilterExpression,
} from "@nerve/types";
import { groupField, groupFields, listOrder } from "./display-words";
import {
  FILTER_WORDS,
  filterWords,
  isDateCondition,
  isDay,
  isId,
  type FilterWord,
  type ListPageFilters,
} from "./filter-words";
import type { MemberIssueQuery, ProjectIssueQuery, WorkspaceIssueQuery } from "./queries";

type Display = {
  layout?: string;
  group_by?: string | null;
  sub_group_by?: string | null;
  order_by?: string;
  sub_issue?: boolean;
};
type FilterField = Exclude<FilterWord, "project_id">;
/** The words of a project's list: every one but the workspace's alone. */
const fields = filterWords.filter((word): word is FilterField => word !== "project_id");
/** The filter controls' names for some of the words. */
const aliases: Record<string, FilterField> = {
  state: "state_id",
  labels: "label_id",
  assignees: "assignee_id",
  created_by: "created_by_id",
  mentions: "mention_id",
  subscriber: "subscriber_id",
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const isDateField = (field: string) => field === "start_date" || field === "target_date";
function cleanValues(field: FilterWord, input: unknown): string[] | undefined {
  if (!Array.isArray(input) || !input.length) return undefined;
  const values: string[] = [];
  for (const value of input) {
    if (typeof value !== "string" || !FILTER_WORDS[field].takes(value)) return undefined;
    values.push(isId(value) ? value.toLowerCase() : value);
  }
  if (isDateField(field) && values.includes("none") && values.length > 1) return undefined;
  return values;
}
function cleanFilters(input: unknown): ProjectIssueFilters {
  const result: ProjectIssueFilters = {};
  if (!isRecord(input)) return result;
  for (const field of fields) {
    const values = cleanValues(field, input[field]);
    if (values) result[field] = values;
  }
  return result;
}

/** Those of them that a member's list takes too. */
const MEMBER_FIELDS: Record<Extract<FilterField, keyof MemberIssueQuery>, true> = {
  state_group: true,
  priority: true,
  label_id: true,
  start_date: true,
  target_date: true,
};
const cleanMemberFields = (input: unknown): ProjectIssueFilters =>
  Object.fromEntries(Object.entries(cleanFilters(input)).filter(([field]) => field in MEMBER_FIELDS));

/** Invalid values or unrepresentable ANDs clear the whole field, never widen it into an OR. */
export function toProjectFilters(expression: TWorkItemFilterExpression): ProjectIssueFilters {
  const result: ProjectIssueFilters = {};
  if (!isRecord(expression)) return result;
  const conditions = "and" in expression ? expression.and : [expression];
  if (!Array.isArray(conditions)) return result;
  const seen = new Set<FilterField>();
  const invalid = new Set<FilterField>();
  for (const condition of conditions) {
    if (!isRecord(condition) || "and" in condition) continue;
    for (const [key, input] of Object.entries(condition)) {
      const at = key.lastIndexOf("__");
      const property = key.slice(0, at);
      const field = fields.find((candidate) => candidate === (aliases[property] ?? property));
      if (!field) continue;
      const operator = key.slice(at + 2);
      const date = isDateField(field);
      if (seen.has(field) && !date) invalid.add(field);
      seen.add(field);
      if (typeof input !== "string" || !(date ? ["exact", "range"] : ["exact", "in"]).includes(operator)) {
        invalid.add(field);
        continue;
      }
      const value = input === "None" ? "none" : input;
      const values =
        operator === "range"
          ? [value.replace(",", "..")]
          : operator === "in"
            ? value.split(",").map((v) => (v === "None" ? "none" : v))
            : [value];
      // A date exact condition is a single day/none; range must carry both slots, including an empty bound.
      if (date && (operator === "range" ? value.split(",").length !== 2 : value !== "none" && !isDay(value))) {
        invalid.add(field);
        continue;
      }
      const cleaned = cleanValues(field, values);
      if (!cleaned) invalid.add(field);
      else result[field] = [...(result[field] ?? []), ...cleaned];
    }
  }
  for (const field of invalid) delete result[field];
  return cleanFilters(result);
}

/**
 * A cycle's page lists its cycle's work items, a module's page its module's: neither holds its own page's key, which
 * nerve refuses (P5b R9, P6b R12). `never` keeps the key out of any value, literal or not (P7b R18).
 */
export type CyclePageFilters = Omit<ProjectIssueFilters, "cycle_id"> & { cycle_id?: never };
export type ModulePageFilters = Omit<ProjectIssueFilters, "module_id"> & { module_id?: never };

/** A cycle's page's filters: the project page's without its own key. */
export function toCycleFilters(expression: TWorkItemFilterExpression): CyclePageFilters {
  const { cycle_id: _own, ...filters } = toProjectFilters(expression);
  return filters;
}

/** A module's page's filters: the project page's without its own key. */
export function toModuleFilters(expression: TWorkItemFilterExpression): ModulePageFilters {
  const { module_id: _own, ...filters } = toProjectFilters(expression);
  return filters;
}

/** The workspace's pages' filters: the contract's 11 words, neither a cycle nor a module (M7/P6b spec 2.4, R5). */
export type WorkspacePageFilters = Omit<ListPageFilters, "cycle_id" | "module_id"> & {
  cycle_id?: never;
  module_id?: never;
};

/** The one validated project condition of an expression; none when it holds no project condition, or more than one. */
function projectIdsOf(expression: TWorkItemFilterExpression): string[] | undefined {
  const nodes = isRecord(expression) ? ("and" in expression ? expression.and : [expression]) : [];
  const projects = Array.isArray(nodes)
    ? nodes.flatMap((node) =>
        isRecord(node) && !("and" in node) ? Object.entries(node).filter(([key]) => key.startsWith("project_id__")) : []
      )
    : [];
  const [key, value] = projects.length === 1 ? projects[0] : [];
  const ids =
    typeof value === "string"
      ? key === "project_id__in"
        ? value.split(",")
        : key === "project_id__exact"
          ? [value]
          : undefined
      : undefined;
  return cleanValues("project_id", ids);
}

/** Member views additionally accept one validated project condition. */
export function toMemberFilters(
  expression: TWorkItemFilterExpression
): ProjectIssueFilters & Pick<MemberIssueQuery, "project_id"> {
  const result = cleanMemberFields(toProjectFilters(expression));
  const projectIds = projectIdsOf(expression);
  return { ...result, ...(projectIds ? { project_id: projectIds } : {}) };
}

/** A workspace's page's filters: the project page's ten words besides a cycle and a module, and its projects. */
export function toWorkspaceFilters(expression: TWorkItemFilterExpression): WorkspacePageFilters {
  const { cycle_id: _cycle, module_id: _module, ...filters } = toProjectFilters(expression);
  const projectIds = projectIdsOf(expression);
  return { ...filters, ...(projectIds ? { project_id: projectIds } : {}) };
}

/** A condition of the filter controls, by the control of the word. */
function asCondition(word: FilterWord, operator: TSupportedOperators, value: string): TWorkItemFilterConditionData {
  const key: TWorkItemFilterConditionKey = `${word}__${operator}`;
  return { [key]: value };
}

/** A list page's filters in the controls' words, a workspace's projects last (M7/P6b spec 2.4). */
export function toFilterExpression(filters: ListPageFilters): TWorkItemFilterExpression {
  const and = filterWords.flatMap((word) => {
    const values = cleanValues(word, filters?.[word]) ?? [];
    if (!values.length) return [];
    if (!isDateField(word)) return [asCondition(word, "in", values.join(","))];
    return values.map((value) =>
      value.includes("..") ? asCondition(word, "range", value.replace("..", ",")) : asCondition(word, "exact", value)
    );
  });
  return and.length ? { and } : {};
}

export function projectListQuery(filters: ProjectIssueFilters, display: Display = {}): ProjectIssueQuery {
  display ??= {};
  const [groupBy, sub] = groupFields(display);
  return {
    ...cleanFilters(filters),
    order_by: listOrder(display.order_by),
    sub_issue: display.sub_issue !== false,
    ...(groupBy && groupBy !== "project_id" ? { group_by: groupBy } : {}),
    ...(groupBy && groupBy !== "project_id" && sub && sub !== groupBy && sub !== "project_id"
      ? { sub_group_by: sub }
      : {}),
  };
}
export function memberListQuery(
  filters: ProjectIssueFilters & Pick<MemberIssueQuery, "project_id">,
  display: Display = {},
  relation: MemberIssueQuery["relation"]
): MemberIssueQuery {
  display ??= {};
  const groupBy = groupField(display.group_by);
  const cleaned = cleanMemberFields(filters);
  const projectIds = cleanValues("project_id", filters?.project_id);
  return {
    relation,
    ...(projectIds ? { project_id: projectIds } : {}),
    ...cleaned,
    order_by: listOrder(display.order_by),
    sub_issue: display.sub_issue !== false,
    // Groupings nerve refuses on a member list (422); the cycle and module ones with them (P7b R22).
    ...(groupBy && !["state_id", "assignee_id", "created_by_id", "cycle_id", "module_id"].includes(groupBy)
      ? { group_by: groupBy }
      : {}),
  };
}

/** The workspace's list's query (M7/P6b spec 2.4): its projects, its ten other words and order; flat, never grouped. */
export function workspaceListQuery(filters: WorkspacePageFilters, display: Display = {}): WorkspaceIssueQuery {
  display ??= {};
  const projectIds = cleanValues("project_id", filters?.project_id);
  const { cycle_id: _cycle, module_id: _module, ...words } = cleanFilters(filters);
  return {
    ...(projectIds ? { project_id: projectIds } : {}),
    ...words,
    order_by: listOrder(display.order_by),
    sub_issue: display.sub_issue !== false,
  };
}

/** Existing display controls name groups differently from the generated wire vocabulary. */
export function issueFieldForGroup(field: string): keyof Issue {
  return groupedIssueField(groupField(field) ?? "state_id");
}

/** The work item field holding a wire grouping's keys; a state's group is read through its state. */
export function groupedIssueField(field: IssueListGroupField): keyof Issue {
  switch (field) {
    case "label_id":
      return "label_ids";
    case "assignee_id":
      return "assignee_ids";
    case "module_id":
      return "module_ids";
    case "state_group":
      return "state_id";
    default:
      return field;
  }
}

export type IssueListOptions = { limit: number; query?: ProjectIssueQuery };

/** Intersect validated date predicates without emitting the protocol's illegal none/date combination. */
export function intersectTargetDates(
  saved: string[] | undefined,
  window: string[] | undefined
): {
  target_date: string[] | undefined;
  empty: boolean;
} {
  if (!saved?.length || !window?.length) return { target_date: window ?? saved, empty: false };
  const terms = [...saved, ...window];
  if (!terms.every(isDateCondition)) throw new Error("Invalid date intersection");
  if (terms.includes("none")) return { target_date: ["none"], empty: terms.some((term) => term !== "none") };
  let lower = "";
  let upper = "";
  for (const term of terms) {
    const [from, to] = term.includes("..") ? term.split("..") : [term, term];
    if (from && (!lower || from > lower)) lower = from;
    if (to && (!upper || to < upper)) upper = to;
  }
  const empty = Boolean(lower && upper && lower > upper);
  return { target_date: empty ? saved : [lower === upper ? lower : `${lower}..${upper}`], empty };
}
