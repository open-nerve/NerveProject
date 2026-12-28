/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { IssueListGroupField } from "@nerve/api-client";
import { mayBeInSeveral } from "./issue-membership";
import type { Group, PagedGroups } from "./paged-groups";

/** What a list's query divides it by: into groups, a board's columns, and each of those into the cells of its lanes. */
type Grouping = Readonly<{ group_by?: IssueListGroupField; sub_group_by?: IssueListGroupField }>;

/**
 * How many work items the parts hold together: the sum of what each holds, as one may have been read again by itself
 * since nerve last counted them together. Where a work item may be in several of them that sum counts it more than
 * once: there nerve's count stands, kept between what the largest part holds and the sum.
 */
function among(parts: readonly number[], counted: number, field: IssueListGroupField): number {
  const sum = parts.reduce((total, part) => total + part, 0);
  return mayBeInSeveral(field) ? Math.min(Math.max(counted, ...parts), sum) : sum;
}

/** How many work items a group holds: a board's column of lanes as many as its cells. */
export function groupTotal(group: Group, { sub_group_by }: Grouping): number {
  return group.subgroups && sub_group_by
    ? among(
        [...group.subgroups.values()].map((cell) => cell.total),
        group.total,
        sub_group_by
      )
    : group.total;
}

/** How many work items the whole list holds. */
export function listTotal(value: PagedGroups, grouping: Grouping): number {
  return grouping.group_by
    ? among(
        [...value.groups.values()].map((group) => groupTotal(group, grouping)),
        value.total,
        grouping.group_by
      )
    : value.total;
}

/**
 * Whether the groups, and a board's lanes, can hold as many work items together as nerve counts in the list, and the
 * cells of each as many as it counts there: they cannot once someone else has changed one that has not been read since.
 */
export function makeUpTheList(value: PagedGroups, grouping: Grouping): boolean {
  const { sub_group_by } = grouping;
  const lanes = [...(value.subgroupTotals ?? [])];
  return (
    listTotal(value, grouping) === value.total &&
    [...value.groups.values()].every((group) => groupTotal(group, grouping) === group.total) &&
    lanes.every(([lane, counted]) => laneTotal(value, lane, grouping) === counted) &&
    (!sub_group_by ||
      among(
        lanes.map(([, counted]) => counted),
        value.total,
        sub_group_by
      ) === value.total)
  );
}

/** How many work items a board's lane holds, across its columns; undefined for a lane the board does not have. */
export function laneTotal(value: PagedGroups, lane: string, { group_by }: Grouping): number | undefined {
  const counted = value.subgroupTotals?.get(lane);
  if (counted === undefined || !group_by) return counted;
  const cells = [...value.groups.values()].map((group) => group.subgroups?.get(lane)?.total ?? 0);
  return among(cells, counted, group_by);
}
