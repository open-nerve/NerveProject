/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// nerve's list of a project's work items as its server answers it: of the work items it holds when it is asked, those
// the query selects, by the query's groups, in its order, a page of its limit from after its cursor; a group with no
// work item is left out. For the tests whose pages must fit together, whatever is asked in between; most is the most
// work items it gives in a page, whatever the limit, for a page's layout whose own is more than a test should draw.
import type { Issue, IssuePage } from "@nerve/api-client";
import { json, type Call } from "@/lib/auth/fake-nerve";

type Query = Record<string, string | undefined>;
type Key = string | number | null;

/** The groups of a field the work item is in. */
const keysOf = (issue: Issue, field: string): string[] => {
  const several: Query = { label_id: "label_ids", assignee_id: "assignee_ids", module_id: "module_ids" };
  const value = issue[(several[field] ?? field) as keyof Issue] as string[] | string | null;
  return value?.length ? [value].flat() : ["none"];
};
const FILTERS = ["state_id", "priority", "label_id", "cycle_id"];

export class FakeIssueLists {
  private readonly issues = new Map<string, Issue>();
  constructor(
    issues: readonly Issue[],
    private readonly most = 100
  ) {
    for (const issue of issues) this.set(issue);
  }
  /** nerve holds the work item so from now on. */
  set(issue: Issue): void {
    this.issues.set(issue.id, issue);
  }
  remove(id: string): void {
    this.issues.delete(id);
  }
  answer(call: Call): void {
    call.answer(json(200, this.page(call.query)));
  }
  page(query: Query): IssuePage {
    const { group_by, sub_group_by, group_key, sub_group_key } = query;
    const selected = [...this.issues.values()].filter(
      (issue) =>
        (issue.archived_at !== null) === (query.archived === "true") &&
        FILTERS.every(
          (field) => !query[field] || keysOf(issue, field).some((key) => query[field]!.split(",").includes(key))
        )
    );
    const within = (rows: Issue[], field: string | undefined, key: string | undefined) =>
      field === undefined || key === undefined ? rows : rows.filter((issue) => keysOf(issue, field).includes(key));
    if (group_by === undefined || group_key !== undefined) {
      const group = within(selected, group_by, group_key);
      const rows = within(group, sub_group_by, sub_group_key);
      const whole = group_by === undefined ? {} : { list_total: selected.length };
      const beside =
        sub_group_key === undefined
          ? {}
          : { group_total: group.length, subgroup_total: within(selected, sub_group_by, sub_group_key).length };
      return { total: rows.length, ...whole, ...beside, ...this.rows(rows, query) };
    }
    const keys = (rows: Issue[], field: string) =>
      [...new Set(rows.flatMap((issue) => keysOf(issue, field)))].toSorted();
    return {
      total: selected.length,
      groups: keys(selected, group_by).map((key) => {
        const group = within(selected, group_by, key);
        if (sub_group_by === undefined) return Object.assign({ key, total: group.length }, this.rows(group, query));
        return {
          key,
          total: group.length,
          subgroups: keys(group, sub_group_by).map((subgroup) => {
            const cell = within(group, sub_group_by, subgroup);
            return Object.assign({ key: subgroup, total: cell.length }, this.rows(cell, query));
          }),
        };
      }),
      ...(sub_group_by === undefined
        ? {}
        : {
            subgroup_totals: keys(selected, sub_group_by).map((key) => ({
              key,
              total: within(selected, sub_group_by, key).length,
            })),
          }),
    };
  }
  /** A page of the rows, from after the row the cursor names by its key and ID, as the last of the page before. */
  private rows(issues: Issue[], query: Query): { data: Issue[]; next_cursor: string | null } {
    const order = query.order_by ?? "-created_at";
    const direction = order.startsWith("-") ? -1 : 1;
    const at = (issue: Issue): [Key, string] => [issue[order.replace(/^-/, "") as keyof Issue] as Key, issue.id];
    const compare = ([a, x]: [Key, string], [b, y]: [Key, string]): number => {
      if (a === null || b === null) if (a !== b) return a === null ? 1 : -1;
      const compared = a === b ? (x < y ? -1 : Number(x > y)) : a! < b! ? -1 : 1;
      return compared * direction;
    };
    const after = query.cursor === undefined ? undefined : (JSON.parse(query.cursor) as [Key, string]);
    const left = issues
      .toSorted((a, b) => compare(at(a), at(b)))
      .filter((issue) => !after || compare(at(issue), after) > 0);
    const data = left.slice(0, Math.min(this.most, Number(query.limit ?? 50)));
    return { data, next_cursor: data.length < left.length ? JSON.stringify(at(data.at(-1)!)) : null };
  }
}
