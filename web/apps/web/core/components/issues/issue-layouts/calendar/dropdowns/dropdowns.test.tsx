// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { issueSelectionTab, selectionButton } from "@/components/core/modals/fake-issue-selection";
import type { RootStore } from "@/store/root.store";
import { CalendarMonthsDropdown, CalendarOptionsDropdown } from ".";

// The names of the calendar's month picker and options, for one who does not see their icons, and the weekends' switch.

const bound = vi.hoisted(() => ({ app: undefined as RootStore | undefined }));
vi.mock("@/hooks/store/store-context", async () => ({
  get rootStore() {
    return bound.app;
  },
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "one" } }, publicClient: {} }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));

let tab: Awaited<ReturnType<typeof issueSelectionTab>>;
beforeEach(async () => {
  tab = await issueSelectionTab();
  bound.app = tab.app;
  tab.app.issue.issueCalendarView.updateCalendarFilters({ activeMonthDate: new Date(2026, 11, 1) });
});
afterEach(async () => tab.close());

const named = (name: string) => document.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`);
const press = (element: HTMLElement) =>
  act(async () => {
    element.click();
    await vi.advanceTimersByTimeAsync(300);
  });

it("names the arrows of the month picker by the years they go to", async () => {
  await tab.render(<CalendarMonthsDropdown calendarLayout="month" />);
  await press(selectionButton("December 2026"));
  await press(named("issue.calendar.previous_year")!);
  expect(selectionButton("December 2025")).toBeDefined();
  await press(named("issue.calendar.next_year")!);
  await press(named("issue.calendar.next_year")!);
  expect(selectionButton("December 2027")).toBeDefined();
});

it("names each layout, and a week it holds no days of, in the page's language", async () => {
  tab.app.issue.issueCalendarView.updateCalendarFilters({
    activeMonthDate: new Date(2026, 11, 1),
    activeWeekDate: new Date(2030, 0, 1),
  });
  await tab.render(
    <>
      <CalendarMonthsDropdown calendarLayout="week" />
      <CalendarOptionsDropdown calendarLayout="week" showWeekends={false} updateCalendar={() => {}} />
    </>
  );
  expect(selectionButton("issue.calendar.week_view")).toBeDefined();
  await press(named("common.options")!);
  expect(selectionButton("issue.calendar.month_layout").querySelector("svg")).toBeNull();
  expect(selectionButton("issue.calendar.week_layout").querySelector("svg")).not.toBeNull();
});

/** The weekends' switch and the text it stands with, its label. */
const weekends = {
  switch: () => document.querySelector<HTMLElement>('[role="switch"]'),
  text: () => document.querySelector<HTMLElement>('label:has([role="switch"])'),
};
it.each(
  (["switch", "text"] as const).flatMap((pressed) => [
    { pressed, width: 1280, open: true },
    { pressed, width: 700, open: false },
  ])
)(
  "names the options, and turns the weekends once by its $pressed; the options are open after it at $width: $open",
  async ({ pressed, width, open }) => {
    vi.stubGlobal("innerWidth", width);
    const changes: unknown[] = [];
    await tab.render(
      <CalendarOptionsDropdown calendarLayout="month" showWeekends={false} updateCalendar={(c) => changes.push(c)} />
    );
    // by its name, not by its text, which a narrow window hides
    await press(named("common.options")!);
    expect(weekends.switch()!.getAttribute("aria-label")).toBe("common.actions.show_weekends");
    expect(weekends.switch()!.closest("button")).toBeNull();
    expect(weekends.text()!.textContent).toBe("common.actions.show_weekends");

    await press(weekends[pressed]()!);
    expect(changes).toEqual([{ show_weekends: true }]);
    expect(weekends.switch() !== null).toBe(open);
  }
);
