// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// The filters row's own words are the page's language's (P6a spec 2.7, R21): it says Clear all, Save view, Update view,
// and Confirming while the update is out (fake-i18n: a text is its key; en's words are unchanged). While the page says its draft is being saved
// (R29), the row stops its ways of changing it; unless it says so, they work. The row and the filter are real, over a
// session's stores; what Save view and Update view do is the filter's options (the test's).
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { IWorkItemFilterInstance } from "@nerve/shared-state";
import { EIssuesStoreType } from "@nerve/types";
import { button, draw, host, takeDown } from "@/lib/fake-dom";
import { issueStoreTab } from "@/store/issue/fake-issue-tab";
import { FiltersRow } from "./filters-row";

let tab: Awaited<ReturnType<typeof issueStoreTab>>;
beforeEach(async () => {
  vi.useFakeTimers();
  tab = await issueStoreTab();
});
afterEach(async () => {
  await takeDown();
  tab.app.dispose();
});

/** A filter of a view's page, its configs ready, holding a condition; Update view waits for the test. */
function filterOf(id: string) {
  let release: (() => void) | undefined;
  const onViewUpdate = vi.fn(() => new Promise<void>((resolve) => (release = resolve)));
  const filter: IWorkItemFilterInstance = tab.app.workItemFilters.getOrCreateFilter({
    entityType: EIssuesStoreType.PROJECT_VIEW,
    entityId: id,
    initialExpression: { and: [{ priority__in: "high" }] },
    onExpressionChange: () => {},
    expressionOptions: {
      saveViewOptions: { onViewSave: () => {} },
      updateViewOptions: {
        hasAdditionalChanges: true,
        onViewUpdate,
      },
    },
  });
  filter.configManager.setAreConfigsReady(true);
  filter.toggleVisibility(true);
  return { filter, onViewUpdate, release: () => release?.() };
}
const buttons = () => [...host.querySelectorAll("button")].map((control) => control.textContent?.trim());

it("says Clear all, Save view and Update view in the page's language, and Confirming while the update is out", async () => {
  const { filter, onViewUpdate, release } = filterOf("v-some");
  await draw(<FiltersRow filter={filter} />);
  await act(async () => vi.advanceTimersByTimeAsync(500));
  expect(buttons()).toEqual(
    expect.arrayContaining(["common.clear_all", "common.filter_options.save_view", "common.filter_options.update_view"])
  );
  await act(async () => button("common.filter_options.update_view").click());
  await act(async () => button("common.filter_options.confirming").click());
  expect(onViewUpdate).toHaveBeenCalledOnce();
  await act(async () => release());
  await act(async () => vi.advanceTimersByTimeAsync(500));
  // the update done, the display still the page's change (hasAdditionalChanges): Update view again
  await act(async () => button("common.filter_options.update_view").click());
  expect(onViewUpdate).toHaveBeenCalledTimes(2);
});

it.each([
  ["stops its conditions, Add filter, Clear all and Save view while the page's draft is being saved", true],
  ["leaves them working unless the page says so", undefined],
] as const)("%s", async (_, disabled) => {
  const { filter } = filterOf("v-busy");
  await draw(<FiltersRow filter={filter} disabled={disabled} />);
  await act(async () => vi.advanceTimersByTimeAsync(500));
  const busy = disabled === true;
  expect(
    host.querySelector("button[aria-label='common.filter_options.remove']") === null,
    "a condition's controls"
  ).toBe(busy);
  expect(
    buttons().some((text) => text?.includes("common.filter_options.add")),
    "Add filter"
  ).toBe(!busy);
  expect(button("common.clear_all").disabled, "Clear all").toBe(busy);
  expect(button("common.filter_options.save_view").disabled, "Save view").toBe(busy);
  // Update view is the update's own: it says itself out, as ever
  expect(button("common.filter_options.update_view").disabled, "Update view").toBe(false);
});
