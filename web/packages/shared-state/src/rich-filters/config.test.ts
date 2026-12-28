/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { autorun } from "mobx";
import { expect, it } from "vitest";
import { COLLECTION_OPERATOR, EQUALITY_OPERATOR, type TFilterConfig } from "@nerve/types";
import { createFilterConfig, createOperatorConfigEntry, getDatePickerConfig, getMultiSelectConfig } from "@nerve/utils";
import { FilterConfigManager } from "./config-manager";

type Property = "priority" | "start_date";

/** The config of priority, whose operators are "in" and, unless it is turned off, "is". */
const priority = ({ is = true, ...fields }: Partial<TFilterConfig<Property>> & { is?: boolean } = {}) =>
  createFilterConfig<Property>({
    id: "priority",
    label: "Priority",
    isEnabled: true,
    allowMultipleFilters: false,
    supportedOperatorConfigsMap: new Map([
      createOperatorConfigEntry(
        EQUALITY_OPERATOR.EXACT,
        { isEnabled: true, isOperatorEnabled: is, label: "" },
        (params) => getDatePickerConfig(params)
      ),
      createOperatorConfigEntry(
        COLLECTION_OPERATOR.IN,
        { isEnabled: true, isOperatorEnabled: true, label: "" },
        (params) =>
          getMultiSelectConfig(
            { items: ["high"], getId: String, getLabel: String, getValue: String },
            { singleValueOperator: EQUALITY_OPERATOR.EXACT, ...params }
          )
      ),
    ]),
    ...fields,
  });

const managed = (config: TFilterConfig<Property>, applied: Property[] = []) => {
  const manager = new FilterConfigManager<Property>(() => applied);
  manager.register(config);
  return { manager, config: manager.getConfigByProperty("priority")! };
};

it("offers the operators that are on, the first of them first", () => {
  expect(managed(priority()).config.firstOperator).toBe(EQUALITY_OPERATOR.EXACT);
  const { config } = managed(priority({ is: false }));
  expect([config.allEnabledSupportedOperators, config.firstOperator]).toEqual([
    [COLLECTION_OPERATOR.IN],
    COLLECTION_OPERATOR.IN,
  ]);
});

it("says an operator of several values as that of one while it has no more than one", () => {
  const { config } = managed(priority());
  const said = (value: string[] | string | undefined) =>
    config.getDisplayOperatorByValue(COLLECTION_OPERATOR.IN, value);
  expect([said(undefined), said(["high"]), said(["high", "low"])]).toEqual([
    EQUALITY_OPERATOR.EXACT,
    EQUALITY_OPERATOR.EXACT,
    COLLECTION_OPERATOR.IN,
  ]);
});

it.each([
  { what: "one that is on", config: priority(), applied: [], offered: 1 },
  { what: "one that is off", config: priority({ isEnabled: false }), applied: [], offered: 0 },
  { what: "one the list is filtered by", config: priority(), applied: ["priority"], offered: 0 },
  {
    what: "one that may be more than once",
    config: priority({ allowMultipleFilters: true }),
    applied: ["priority"],
    offered: 1,
  },
] as { what: string; config: TFilterConfig<Property>; applied: Property[]; offered: number }[])(
  "offers $what to add: $offered",
  ({ config, applied, offered }) => {
    expect(managed(config, applied).manager.allAvailableConfigs).toHaveLength(offered);
  }
);

it("takes a property's new config into the one its readers hold, and tells no one of the same again", () => {
  const first = priority();
  const { manager, config } = managed(first);
  const read: string[] = [];
  const stop = autorun(() => read.push(config.label));
  manager.register(first);
  expect(read).toEqual(["Priority"]);
  manager.registerAll([priority({ label: "Urgency" })]);
  stop();
  expect(read).toEqual(["Priority", "Urgency"]);
  expect(manager.getConfigByProperty("priority")).toBe(config);
});
