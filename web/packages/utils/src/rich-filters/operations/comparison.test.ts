/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { expect, it } from "vitest";
import { createAndGroupNode, createConditionNode } from "../factories/nodes/core";
import { deepCompareFilterExpressions } from "./comparison";

const priorities = (value: string[]) =>
  createAndGroupNode([createConditionNode({ property: "priority", operator: "in", value })]);

it("takes a condition whose options were chosen in another order for the same", () => {
  expect(deepCompareFilterExpressions(priorities(["high", "low"]), priorities(["low", "high"]))).toBe(true);
});

it("tells apart conditions of other options, however many", () => {
  expect(deepCompareFilterExpressions(priorities(["high", "low"]), priorities(["high", "none"]))).toBe(false);
  expect(deepCompareFilterExpressions(priorities(["high", "low"]), priorities(["high"]))).toBe(false);
});
