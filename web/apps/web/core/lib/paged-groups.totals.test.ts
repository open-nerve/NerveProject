/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// The counts a list shows of itself and of a board's columns and lanes, once some of its groups were read again by
// themselves: nerve's own of the whole were given before that.
import { describe, expect, it } from "vitest";
import type { ProjectIssueQuery } from "@/services/issue/issue-list.service";
import { nonEmptyGroups, type Group, type PagedGroups } from "./paged-groups";
import { groupTotal, laneTotal, listTotal } from "./paged-groups.totals";

const group = (total: number, cells?: Record<string, number>): Group => ({
  total,
  rows: [],
  nextCursor: null,
  boundary: null,
  cursorBoundary: null,
  stale: false,
  ...(cells && { subgroups: new Map(Object.entries(cells).map(([key, cell]) => [key, group(cell)])) }),
});
const list = (total: number, groups: Record<string, Group>, lanes?: Record<string, number>): PagedGroups => ({
  total,
  groups: new Map(Object.entries(groups)),
  ...(lanes && { subgroupTotals: new Map(Object.entries(lanes)) }),
});
const by = (group_by?: ProjectIssueQuery["group_by"], sub_group_by?: ProjectIssueQuery["sub_group_by"]) => ({
  ...(group_by && { group_by }),
  ...(sub_group_by && { sub_group_by }),
});

it("a board's column holds work items while one of its cells does, whatever nerve counted of it before", () => {
  const { groups } = list(1, {
    came: group(0, { high: 0, low: 1 }),
    left: group(1, { high: 0 }),
    flat: group(1),
    none: group(0),
  });
  expect(nonEmptyGroups(groups)).toEqual(["came", "flat"]);
});

describe("how many work items a list holds", () => {
  it.each([
    ["flat, as nerve counted them", list(7, { "": group(7) }), by(), 7],
    ["as many as its groups hold", list(1, { A: group(2), B: group(3) }), by("state_id"), 5],
    ["none once its groups hold none", list(1, { A: group(0) }), by("state_id"), 0],
    ["as many as its groups' cells hold", list(1, { A: group(1, { x: 2, y: 1 }) }), by("state_id", "priority"), 3],
  ])("%s", (_, value, query, total) => {
    expect(listTotal(value, query)).toBe(total);
  });

  it.each([
    ["the last count of them all, while the groups allow it", 3, [2, 2], 3],
    ["at least those of its largest group", 1, [2, 1], 2],
    ["at most those of all its groups", 5, [2, 1], 3],
    ["none once its groups hold none", 1, [0, 0], 0],
  ])("grouped by what a work item may have several of: %s", (_, counted, totals, total) => {
    const groups = Object.fromEntries(totals.map((held, n) => [`label-${n}`, group(held)]));
    for (const field of ["label_id", "assignee_id", "module_id"] as const)
      expect(listTotal(list(counted, groups), by(field)), field).toBe(total);
  });
});

describe("how many work items a board's column and lane hold", () => {
  const board = list(3, { A: group(1, { high: 2, low: 1 }), B: group(1, { high: 1 }) }, { high: 1, low: 1, none: 0 });

  it("as many as their cells", () => {
    const query = by("state_id", "priority");
    expect([...board.groups.values()].map((column) => groupTotal(column, query))).toEqual([3, 1]);
    expect(["high", "low", "none"].map((lane) => laneTotal(board, lane, query))).toEqual([3, 1, 0]);
  });

  it("a column of cells that share work items as many as nerve counted, within what its cells allow", () => {
    const query = by("state_id", "label_id");
    expect([...board.groups.values()].map((column) => groupTotal(column, query))).toEqual([2, 1]);
    // a work item is in one column alone, so a lane's cells share none
    expect(laneTotal(board, "high", query)).toBe(3);
  });

  it("a lane across columns that share work items likewise", () => {
    expect(laneTotal(board, "high", by("label_id", "priority"))).toBe(2);
  });

  it("a column of no lanes as nerve counted it, and nothing of a lane the board does not have", () => {
    expect(groupTotal(group(4), by("state_id"))).toBe(4);
    expect(laneTotal(list(4, { A: group(4) }), "high", by("state_id"))).toBeUndefined();
  });
});
