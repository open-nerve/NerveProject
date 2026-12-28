/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { autorun } from "mobx";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  COLLECTION_OPERATOR,
  COMPARISON_OPERATOR,
  EIssuesStoreType,
  EQUALITY_OPERATOR,
  type TWorkItemFilterExpression,
} from "@nerve/types";
import {
  createFilterConfig,
  createOperatorConfigEntry,
  getDatePickerConfig,
  getDateRangePickerConfig,
  getMultiSelectConfig,
} from "@nerve/utils";
import { WorkItemFilterStore, type IWorkItemFilterInstance } from "./filter.store";

// The filters of a list of work items: what each change of their conditions leaves, in the words
// the preferences keep them by, and what of it the page is told to save.

const page = [EIssuesStoreType.PROJECT, "p-web"] as const;
const high = { priority__in: "high" };
const todo = { state_id__in: "s-todo,s-doing" };
let store: WorkItemFilterStore;
let told: TWorkItemFilterExpression[];
const filterOf = (initialExpression?: TWorkItemFilterExpression): IWorkItemFilterInstance =>
  store.getOrCreateFilter({
    entityType: page[0],
    entityId: page[1],
    initialExpression,
    onExpressionChange: (expression) => told.push(expression),
  });
/** The conditions, as the row draws them. */
const conditions = (filter: IWorkItemFilterInstance) =>
  filter.allConditions.map(({ property, operator, value }) => [property, operator, value]);
const idOf = (filter: IWorkItemFilterInstance, property: string) =>
  filter.allConditions.find((condition) => condition.property === property)!.id;

beforeEach(() => {
  store = new WorkItemFilterStore();
  told = [];
});

describe("the expression it starts from", () => {
  it.each<[string, unknown, unknown[]]>([
    ["none", undefined, []],
    ["an empty one", {}, []],
    ["one condition", high, [["priority", "in", "high"]]],
    [
      "several",
      { and: [high, todo] },
      [
        ["priority", "in", "high"],
        ["state_id", "in", ["s-todo", "s-doing"]],
      ],
    ],
    ["the days between two", { start_date__range: "2026-10-01," }, [["start_date", "range", ["2026-10-01", ""]]]],
    ["a day, whatever it holds", { start_date__exact: "a,b" }, [["start_date", "exact", "a,b"]]],
    ["an unknown property's", { color__in: "red" }, []],
    ["one among them unknown", { and: [high, { color__in: "red" }] }, []],
    ["a group of none", { and: [] }, []],
    ["two in one", { ...high, ...todo }, []],
  ])("%s", (_, expression, held) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const filter = filterOf(expression as TWorkItemFilterExpression);
    expect(conditions(filter)).toEqual(held);
    expect([filter.hasActiveFilters, filter.isVisible, filter.hasChanges]).toEqual([
      held.length > 0,
      held.length > 0,
      false,
    ]);
    expect(told).toEqual([]);
  });
});

describe("a change of the conditions", () => {
  it("adds one without a value untold, and tells it once it has one", () => {
    const filter = filterOf(high);
    filter.addCondition({
      property: "state_id",
      operator: COLLECTION_OPERATOR.IN,
      value: undefined,
    });
    expect([told, filter.hasChanges, filter.allConditions.length]).toEqual([[], false, 2]);
    filter.updateConditionValue(idOf(filter, "state_id"), ["s-todo", "s-doing"]);
    expect([told, filter.hasChanges]).toEqual([[{ and: [high, todo] }], true]);
  });

  it("tells a value once, and takes its condition out with its last option", () => {
    const filter = filterOf({ and: [high, todo] });
    filter.updateConditionValue(idOf(filter, "state_id"), ["s-todo", "s-doing"]);
    expect(told).toEqual([]);
    filter.updateConditionValue(idOf(filter, "state_id"), ["s-doing", "s-todo"]);
    expect([told, filter.hasChanges]).toEqual([[{ and: [high, { state_id__in: "s-doing,s-todo" }] }], false]);
    filter.updateConditionValue(idOf(filter, "state_id"), []);
    expect([told.at(-1), conditions(filter)]).toEqual([high, [["priority", "in", "high"]]]);
    filter.updateConditionValue(idOf(filter, "priority"), undefined);
    expect([told.at(-1), filter.hasActiveFilters]).toEqual([{}, false]);
  });

  it("another property drops the value; of a condition not there, nothing", () => {
    const filter = filterOf({ and: [high, todo] });
    filter.updateConditionProperty(idOf(filter, "state_id"), "label_id", COLLECTION_OPERATOR.IN);
    expect([told, conditions(filter)[1]]).toEqual([[high], ["label_id", "in", undefined]]);
    filter.updateConditionProperty("gone", "label_id", COLLECTION_OPERATOR.IN);
    filter.updateConditionOperator("gone", EQUALITY_OPERATOR.EXACT);
    filter.updateConditionValue("gone", "x");
    filter.removeCondition("gone");
    expect(told).toHaveLength(1);
  });

  it("another operator keeps the value where both take the same, and drops it where not", () => {
    const filter = filterOf({ and: [high, { start_date__exact: "2026-10-01" }] });
    const named = { isEnabled: true, isOperatorEnabled: true, label: "" };
    filter.configManager.registerAll([
      createFilterConfig({
        id: "priority",
        label: "Priority",
        isEnabled: true,
        allowMultipleFilters: false,
        supportedOperatorConfigsMap: new Map(
          [COLLECTION_OPERATOR.IN, EQUALITY_OPERATOR.EXACT].map((operator) =>
            createOperatorConfigEntry(operator, named, (params) =>
              getMultiSelectConfig(
                { items: ["high"], getId: String, getLabel: String, getValue: String },
                { singleValueOperator: EQUALITY_OPERATOR.EXACT, ...params }
              )
            )
          )
        ),
      }),
      createFilterConfig({
        id: "start_date",
        label: "Start",
        isEnabled: true,
        allowMultipleFilters: true,
        supportedOperatorConfigsMap: new Map([
          createOperatorConfigEntry(EQUALITY_OPERATOR.EXACT, named, (params) => getDatePickerConfig(params)),
          createOperatorConfigEntry(COMPARISON_OPERATOR.RANGE, named, (params) => getDateRangePickerConfig(params)),
        ]),
      }),
    ]);
    filter.updateConditionOperator(idOf(filter, "priority"), EQUALITY_OPERATOR.EXACT);
    expect(told).toEqual([{ and: [{ priority__exact: "high" }, { start_date__exact: "2026-10-01" }] }]);
    filter.updateConditionOperator(idOf(filter, "start_date"), COMPARISON_OPERATOR.RANGE);
    expect([told.at(-1), conditions(filter)[1]]).toEqual([
      { priority__exact: "high" },
      ["start_date", "range", undefined],
    ]);
    // without a value, its operator is no change of what is saved
    filter.updateConditionOperator(idOf(filter, "start_date"), EQUALITY_OPERATOR.EXACT);
    expect(told).toHaveLength(2);
    // a property that may be filtered by once is offered no more, one that may be twice still is
    expect(filter.configManager.allAvailableConfigs.map((config) => config.id)).toEqual(["start_date"]);
  });

  it("takes one out, told only of one with a value, and all of them at once", () => {
    const filter = filterOf({ and: [high, todo] });
    filter.addCondition({
      property: "label_id",
      operator: COLLECTION_OPERATOR.IN,
      value: undefined,
    });
    filter.removeCondition(idOf(filter, "label_id"));
    expect(told).toEqual([]);
    filter.removeCondition(idOf(filter, "priority"));
    expect(told).toEqual([todo]);
    filter.clearFilters();
    expect([told, filter.allConditions]).toEqual([[todo, {}], []]);
    filter.clearFilters();
    expect(told).toHaveLength(2);
  });
});

describe("what is saved of it", () => {
  it("a reset is the new baseline, told; one of a person's change keeps the old", () => {
    const filter = filterOf(high);
    filter.resetExpression(todo, false);
    expect([told, filter.hasChanges]).toEqual([[todo], true]);
    filter.resetExpression({ and: [high, todo] });
    expect([told.length, filter.hasChanges]).toEqual([2, false]);
  });

  it("offers Save view and Update view by the page's options, and takes an update for the baseline", async () => {
    const filter = filterOf(high);
    const [onViewSave, onViewUpdate] = [vi.fn(), vi.fn()];
    expect([filter.canSaveView, filter.canUpdateView]).toEqual([false, false]);
    filter.updateExpressionOptions({ saveViewOptions: { onViewSave }, updateViewOptions: { onViewUpdate } });
    expect([filter.canSaveView, filter.canUpdateView]).toEqual([true, false]);
    await filter.updateView();
    expect(onViewUpdate).not.toHaveBeenCalled();
    filter.resetExpression(todo, false);
    await filter.saveView();
    expect([onViewSave.mock.calls, filter.canUpdateView]).toEqual([[[todo]], true]);
    await filter.updateView();
    expect([onViewUpdate.mock.calls, filter.canUpdateView, filter.hasChanges]).toEqual([[[todo]], false, false]);
    filter.updateExpressionOptions({ updateViewOptions: { onViewUpdate, hasAdditionalChanges: true } });
    expect(filter.canUpdateView).toBe(true);
    filter.updateExpressionOptions({
      saveViewOptions: { onViewSave, isDisabled: true },
      updateViewOptions: { onViewUpdate, hasAdditionalChanges: true, isDisabled: true },
    });
    expect([filter.canSaveView, filter.canUpdateView]).toEqual([false, false]);
  });
});

describe("the server's answer to a save", () => {
  it("is the baseline from then on, told to no one, and shown where it filters otherwise", () => {
    const filter = filterOf(high);
    filter.markSaved(todo);
    expect([conditions(filter), filter.hasChanges, told]).toEqual([
      [["state_id", "in", ["s-todo", "s-doing"]]],
      false,
      [],
    ]);
  });

  it("leaves the conditions where it filters alike, so that the control in use in one stays", () => {
    const filter = filterOf(high);
    filter.resetExpression({ and: [todo, high] }, false);
    const before = filter.allConditions.map(({ id }) => id);
    filter.markSaved({ and: [high, { state_id__in: "s-doing,s-todo" }] });
    expect(filter.allConditions.map(({ id }) => id)).toEqual(before);
    expect(filter.hasChanges).toBe(false);
  });
});

describe("the filters of several pages", () => {
  it("keeps each page's own, the same while it is shown, with the options and the callback given last", () => {
    const filter = filterOf(high);
    const later: TWorkItemFilterExpression[] = [];
    const again = store.getOrCreateFilter({
      entityType: page[0],
      entityId: page[1],
      // the page has its conditions already: what it would start from is not read
      initialExpression: todo,
      expressionOptions: { saveViewOptions: { onViewSave: vi.fn() } },
      onExpressionChange: (expression) => later.push(expression),
    });
    expect(again).toBe(filter);
    expect([conditions(again), again.canSaveView]).toEqual([[["priority", "in", "high"]], true]);
    again.clearFilters();
    expect([told, later]).toEqual([[], [{}]]);
    expect(store.getFilter(EIssuesStoreType.CYCLE, page[1])).toBeUndefined();
  });

  it("forgets a page's once it is left: it starts anew", () => {
    const filter = filterOf(high);
    store.deleteFilter(...page);
    expect(store.getFilter(...page)).toBeUndefined();
    expect(filterOf(todo)).not.toBe(filter);
  });
});

describe("a page's change of its filters from elsewhere", () => {
  it("a row beside the list adds its value, then changes it; without the page's filters it does nothing", () => {
    const choose = (value: string[]) =>
      store.updateFilterValueFromSidebar(...page, { property: "priority", operator: COLLECTION_OPERATOR.IN, value });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    choose(["high"]);
    expect(store.getFilter(...page)).toBeUndefined();
    const filter = filterOf(todo);
    choose(["high"]);
    choose(["high", "low"]);
    choose([]);
    expect(told).toEqual([{ and: [todo, high] }, { and: [todo, { priority__in: "high,low" }] }, todo]);
    expect(conditions(filter)).toEqual([["state_id", "in", ["s-todo", "s-doing"]]]);
  });

  it("another page's conditions replace its own, or are saved where it has no filters yet", async () => {
    const saved: TWorkItemFilterExpression[] = [];
    const enter = (value: string[]) =>
      store.updateFilterExpressionFromConditions(
        ...page,
        [
          { property: "priority", operator: COLLECTION_OPERATOR.IN, value },
          { property: "label_id", operator: COLLECTION_OPERATOR.IN, value: [] },
        ],
        async (expression) => void saved.push(expression)
      );
    vi.spyOn(console, "error").mockImplementation(() => {});
    await enter([]);
    await enter(["high"]);
    expect([saved, told]).toEqual([[high], []]);
    const filter = filterOf(todo);
    await enter(["high"]);
    expect([saved.length, told, filter.hasChanges]).toEqual([1, [high], true]);
  });
});

it("draws again who reads its conditions as they change", () => {
  const filter = filterOf(high);
  const seen: unknown[] = [];
  const stop = autorun(() => seen.push(conditions(filter).length));
  filter.removeCondition(idOf(filter, "priority"));
  stop();
  expect(seen).toEqual([1, 0]);
});
