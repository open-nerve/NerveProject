/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, expect, it, vi } from "vitest";
import {
  COLLECTION_OPERATOR,
  COMPARISON_OPERATOR,
  EQUALITY_OPERATOR,
  WORK_ITEM_FILTER_PROPERTY_KEYS,
  type TWorkItemFilterExpression,
} from "@nerve/types";
import { buildWorkItemFilterExpressionFromConditions, workItemFiltersAdapter } from "./adapter";

// The work items' filters between the page, which holds conditions, and the preferences and the views, which keep an
// expression of them.

afterEach(() => vi.restoreAllMocks());

/** The expression read into the page, then written out again. */
const throughThePage = (expression: TWorkItemFilterExpression) =>
  workItemFiltersAdapter.toExternal(workItemFiltersAdapter.toInternal(expression));

it.each<TWorkItemFilterExpression>([
  {},
  ...WORK_ITEM_FILTER_PROPERTY_KEYS.map((property) => ({ [`${property}__in`]: "one,two" })),
  { priority__exact: "high" },
  { start_date__range: "2026-10-01,2026-10-31" },
  { start_date__range: "2026-10-01," },
  { and: [{ priority__in: "high,low" }, { state_id__in: "s-todo" }, { state_id__in: "s-done" }] },
])("keeps %j as it is, opened and saved unchanged", (expression) => {
  expect(throughThePage(expression)).toEqual(expression);
});

it.each([
  { kept: { priority__in: " high , low ," }, read: ["high", "low"], why: "the blanks and the empty ones dropped" },
  { kept: { priority__in: "high," }, read: "high", why: "one alone" },
  { kept: { priority__exact: "high,low" }, read: "high,low", why: "an operator of one value" },
])("reads the options of $kept: $why", ({ kept, read }) => {
  expect(workItemFiltersAdapter.toInternal(kept).map(({ value }) => value)).toEqual([read]);
});

it.each([
  ["an operator alone", { __in: "a" }],
  ["a property without one", { priority: "high" }],
  ["a name every object has", { constructor__in: "a" }],
])("reads nothing of a condition it does not know, %s, and says so", (_, kept) => {
  const said = vi.spyOn(console, "error").mockImplementation(() => {});
  // the one it knows is not shown alone: the list would be filtered by less than is saved
  const expression = { and: [{ priority__in: "high" }, kept] } as unknown as TWorkItemFilterExpression;
  expect(workItemFiltersAdapter.toInternal(expression)).toEqual([]);
  expect(said).toHaveBeenCalledTimes(1);
});

it("writes one condition alone, several under and, and none of those without a value", () => {
  type Condition = Parameters<typeof buildWorkItemFilterExpressionFromConditions>[0][number];
  const priority: Condition = { property: "priority", operator: COLLECTION_OPERATOR.IN, value: ["high", "low"] };
  const start: Condition = { property: "start_date", operator: COMPARISON_OPERATOR.RANGE, value: ["2026-10-01", ""] };
  const none: Condition = { property: "label_id", operator: EQUALITY_OPERATOR.EXACT, value: undefined };
  const written = buildWorkItemFilterExpressionFromConditions;
  expect(written([priority, none])).toEqual({ priority__in: "high,low" });
  expect(written([priority, start])).toEqual({
    and: [{ priority__in: "high,low" }, { start_date__range: "2026-10-01," }],
  });
  expect(written([none])).toBeUndefined();
  expect(written([])).toBeUndefined();
});
