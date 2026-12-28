/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Issue, IssueListGroupField } from "@nerve/api-client";
import { FILTER_WORDS, filterWords, type FilterWord, type ListPageFilters, type Membership } from "./filter-words";
import { issueSortKey } from "./issue-order";
import type { ListContext } from "./paged-groups";
import type { Before } from "./paged-groups.changes";
import { counterPlace, type CounterRef, type PagePart } from "./paged-groups.refs";
import type { MemberIssueQuery, ProjectIssueQuery, WorkspaceIssueQuery } from "./queries";

/** The fields of which a work item may have several: grouped by one of them, it is in as many groups as it has. */
const SEVERAL = {
  label_id: (issue: Issue) => issue.label_ids,
  assignee_id: (issue: Issue) => issue.assignee_ids,
  module_id: (issue: Issue) => issue.module_ids,
};
/** Whether a work item may be in several groups of a list grouped by the field. */
export const mayBeInSeveral = (field: IssueListGroupField): field is keyof typeof SEVERAL => field in SEVERAL;
/**
 * Whether the groups of a list, or a board's cells, may share work items: what they hold together is then no sum of what
 * each does, and only a read of the whole list counts it.
 */
export const mayShare = (fields: { group_by?: IssueListGroupField; sub_group_by?: IssueListGroupField }): boolean =>
  [fields.group_by, fields.sub_group_by].some((field) => field && mayBeInSeveral(field));
function groupKeys(issue: Issue, field: IssueListGroupField | undefined, context: ListContext): string[] | undefined {
  if (field === undefined) return [""];
  if (mayBeInSeveral(field)) {
    const keys = SEVERAL[field](issue);
    return keys.length ? [...new Set(keys)] : ["none"];
  }
  switch (field) {
    case "state_group": {
      const group = context.catalog.states.get(issue.state_id)?.group;
      return group ? [group] : undefined;
    }
    case "target_date":
      return [issue.target_date ?? "none"];
    default:
      return [issue[field] ?? "none"];
  }
}
function subgroupField(context: ListContext): IssueListGroupField | undefined {
  return "sub_group_by" in context.query ? context.query.sub_group_by : undefined;
}

type QueryWord = keyof ProjectIssueQuery | keyof MemberIssueQuery | keyof WorkspaceIssueQuery;
/** What a word's value in a list's query, undefined where it has none, says of whether the list has the work item. */
type Term = (issue: Issue, value: unknown, context: ListContext) => Membership;
/**
 * The words of the lists' queries beside the filters (FILTER_WORDS), null for one that only divides, orders or pages
 * what the list has. The two tables have every word of the three lists: one that nerve's lists come to take does not
 * compile until it is in one of them, where a list would else keep a work item that its query no longer asks for.
 */
const OTHER_WORDS: Record<Exclude<QueryWord, FilterWord>, Term | null> = {
  // the archived ones are a list of their own
  archived: (issue, archived) => (issue.archived_at !== null) === (archived === true),
  sub_issue: (issue, shown) => shown !== false || issue.parent_id === null,
  relation: (issue, relation, context) => {
    if (context.scope !== "member") return true;
    if (relation === "assigned") return issue.assignee_ids.includes(context.userID);
    return relation === "created" ? issue.created_by_id === context.userID : undefined;
  },
  group_by: null,
  sub_group_by: null,
  group_key: null,
  sub_group_key: null,
  order_by: null,
  limit: null,
  cursor: null,
};
const terms = Object.entries(OTHER_WORDS).flatMap(([word, term]) => (term ? [{ word, term }] : []));

/** Whether the list's query asks for the work item: every word of it does. */
function meetsQuery(issue: Issue, context: ListContext): Membership {
  const query: Readonly<Record<string, unknown>> = context.query;
  const filters: ListPageFilters = context.query;
  let met: Membership = true;
  for (const { word, term } of terms) {
    const said = term(issue, query[word], context);
    if (said === false) return false;
    met &&= said;
  }
  for (const word of filterWords) {
    const values = filters[word];
    if (!values?.length) continue;
    const said = FILTER_WORDS[word].matches(issue, values, context);
    if (said === false) return false;
    met &&= said;
  }
  return met;
}

/** Unknown relationship tables stay unknown; a row never invents mention/subscriber data. */
export function issueMembership(
  issue: Issue | null | undefined,
  context: ListContext,
  ref: CounterRef = { kind: "outer" }
): Membership {
  if (context.scope === "project" && context.empty) return false;
  if (issue === undefined) return undefined;
  if (issue === null) return false;
  if (context.scope === "project" ? issue.project_id !== context.projectID : issue.workspace_id !== context.workspaceID)
    return false;
  let has = meetsQuery(issue, context);
  const { group, subgroup } = counterPlace(ref);
  if (has !== false && group !== undefined)
    has = groupKeys(issue, context.query.group_by, context)?.includes(group) && has;
  if (has !== false && subgroup !== undefined)
    has = groupKeys(issue, subgroupField(context), context)?.includes(subgroup) && has;
  return has;
}
export function issueParts(issue: Issue | null | undefined, context: ListContext): PagePart[] {
  if (!issue || issueMembership(issue, context) === false) return [];
  const groups = groupKeys(issue, context.query.group_by, context) ?? [];
  const subField = subgroupField(context);
  const subgroups = subField ? (groupKeys(issue, subField, context) ?? []) : undefined;
  return groups.flatMap((group) => (subgroups ? subgroups.map((subgroup) => ({ group, subgroup })) : [{ group }]));
}

/**
 * Where a list has a work item, or may have: its groups or cells; null for one that its fields do not name here. One
 * that nerve does not give (null) has no place.
 */
export function issuePlaces(issue: Issue | null, context: ListContext): (PagePart | null)[] {
  const parts = issueParts(issue, context);
  return parts.length || issueMembership(issue, context) === false ? parts : [null];
}

/** Whether the two are one place of a list: a group, a cell of one, or null for one that no fields name. */
export const samePlace = (one: PagePart | null, other: PagePart | null): boolean =>
  one?.group === other?.group && one?.subgroup === other?.subgroup;

/**
 * Where a list is to be read again once a work item that was as before, or not there (null), turns out to be as after:
 * the places it has left, those it has come to, and those it has kept if it comes elsewhere in their order.
 */
export function movedPlaces(before: Issue | null, after: Issue | null, context: ListContext): (PagePart | null)[] {
  const [was, is] = [issuePlaces(before, context), issuePlaces(after, context)];
  const order = context.query.order_by ?? "-created_at";
  const key = (issue: Issue | null) => issue && issueSortKey(issue, order, context.catalog);
  const reordered = key(before) !== key(after);
  const among = (places: (PagePart | null)[], place: PagePart | null) => places.some((one) => samePlace(one, place));
  return was.filter((place) => !among(is, place)).concat(is.filter((place) => reordered || !among(was, place)));
}

/** Preserve the distinction between a create and an unavailable frozen snapshot. */
export function beforeIssue(before: Before): Issue | null | undefined {
  return before.kind === "known" ? before.issue : before.kind === "absent" ? null : undefined;
}
