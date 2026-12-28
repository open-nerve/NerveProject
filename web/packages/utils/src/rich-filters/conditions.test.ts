/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { expect, it } from "vitest";
import { areSameConditions, createFilterCondition } from "./conditions";

const condition = (property: string, value: string[] | undefined) =>
  createFilterCondition({ property, operator: "in", value });
const priorities = (value: string[]) => [condition("priority", value)];

it("takes a condition whose options were chosen in another order for the same", () => {
  expect(areSameConditions(priorities(["high", "low"]), priorities(["low", "high"]))).toBe(true);
});

it("tells apart conditions of other options, however many", () => {
  expect(areSameConditions(priorities(["high", "low"]), priorities(["high", "none"]))).toBe(false);
  expect(areSameConditions(priorities(["high", "low"]), priorities(["high"]))).toBe(false);
});

it("takes the conditions in another order, and one that has no value yet, for the same", () => {
  const [high, todo] = [condition("priority", ["high"]), condition("state_id", ["todo"])];
  expect(areSameConditions([high, todo], [condition("label_id", []), condition("state_id", ["todo"]), high])).toBe(
    true
  );
  expect(areSameConditions([high, todo], [high])).toBe(false);
  expect(areSameConditions([], [condition("label_id", undefined)])).toBe(true);
});
