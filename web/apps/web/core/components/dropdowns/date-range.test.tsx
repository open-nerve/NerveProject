// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, useState, type ComponentProps } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DateRange } from "@nerve/propel/calendar";
import { getDate, renderFormattedPayloadDate } from "@nerve/utils";
import { click, draw, host, settle } from "@/lib/fake-dom";
import { DateRangeDropdown } from "./date-range";
import { calendarDay, clearButton, datesButton, pickDays } from "./fake-calendar";

// How a range of days is picked, by the one control of its seven hosts: in two steps, each told to the host. The first
// day starts a range anew and waits for the other; picked earlier, the other becomes the start; the same day twice is a
// range of one day. An end the range already has alone, or one the calendar does not offer, stays, and one pick sets the
// other. A host keeps every step (a form) or whole ranges alone (a sidebar, a row, a card: Whole); left before the other
// day is picked, the calendar shows the host's range again. The calendar and its popover are the real ones.

vi.mock("@/hooks/store/user", () => ({ useUserProfile: () => ({ data: { start_of_the_week: 1 } }) }));

/** What the host was told, in order: a range as "from → to", its days of November 2026, "-" for none. */
let told: string[];
beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 10, 11, 12) });
  told = [];
});

const dayOf = (day: string | undefined) => (day === undefined || day === "-" ? undefined : getDate(`2026-11-${day}`));
/** "10 → 15" as a range of November 2026. */
function rangeOf(text: string): DateRange {
  const [from, to] = text.split(" → ");
  return { from: dayOf(from), to: dayOf(to) };
}
const say = (range: DateRange) =>
  [range.from, range.to].map((day) => renderFormattedPayloadDate(day)?.slice(-2) ?? "-").join(" → ");

type Control = Partial<ComponentProps<typeof DateRangeDropdown>>;
/** A host of the control, at first with the range of start: it keeps each step, or, of whole ranges, those alone. */
function Host({ start, whole, control }: { start: string; whole: boolean; control?: Control }) {
  const [range, setRange] = useState(() => rangeOf(start));
  return (
    <>
      <DateRangeDropdown
        buttonVariant="border-with-text"
        mergeDates
        value={{ from: range.from, to: range.to }}
        onSelect={(picked: DateRange) => {
          told.push(say(picked));
          if (!whole || !picked.from === !picked.to) setRange(picked);
        }}
        {...control}
      />
      <button type="button">elsewhere</button>
    </>
  );
}
const shown = (start: string, whole: boolean, control?: Control) =>
  draw(<Host start={start} whole={whole} control={control} />);
const pickDates = (days: string) => pickDays(datesButton(), ...days.split(", ").map((day) => `2026-11-${day}`));
/** The days the open calendar marks as the range's. */
const marked = () =>
  [...document.querySelectorAll<HTMLElement>('[data-day][aria-selected="true"]')].map((day) =>
    day.dataset.day?.slice(-2)
  );

const HOSTS = [
  { keeps: "each step", whole: false },
  { keeps: "whole ranges alone", whole: true },
];

describe.each(HOSTS)("in a host that keeps $keeps", ({ whole }) => {
  it.each([
    ["none", "- → -", "10, 15", ["10 → -", "10 → 15"]],
    ["none, the later day first", "- → -", "15, 10", ["15 → -", "10 → 15"]],
    ["none, one day twice", "- → -", "10, 10", ["10 → -", "10 → 10"]],
    ["a range, its start", "10 → 15", "10", ["10 → -"]],
    ["a range, its end", "10 → 15", "15", ["15 → -"]],
    ["a range, a day in it", "10 → 15", "12, 14", ["12 → -", "12 → 14"]],
    ["a range, two days after it", "10 → 15", "20, 25", ["20 → -", "20 → 25"]],
    ["a range, a day after it and one in it", "10 → 15", "20, 12", ["20 → -", "12 → 20"]],
    ["a range, itself", "10 → 15", "10, 15", ["10 → -", "10 → 15"]],
    ["a range of one day, that day", "10 → 10", "10", ["10 → -"]],
    ["a range of one day, that day twice", "10 → 10", "10, 10", ["10 → -", "10 → 10"]],
    ["none, two ranges in turn", "- → -", "10, 15, 20, 25", ["10 → -", "10 → 15", "20 → -", "20 → 25"]],
    ["a start alone, a later day", "10 → -", "15", ["10 → 15"]],
    ["a start alone, an earlier day", "10 → -", "05", ["05 → 10"]],
    ["a start alone, that day", "10 → -", "10", ["10 → 10"]],
    ["an end alone, an earlier day", "- → 15", "10", ["10 → 15"]],
    ["an end alone, a later day", "- → 15", "20", ["15 → 20"]],
  ])("tells it each step from %s", async (_, start, days, steps) => {
    await shown(start, whole);
    await pickDates(days);
    expect(told).toEqual(steps);
  });

  // the calendar offers the days from the 11th, today, at whatever hour it is now, to the 20th
  it.each([
    ["a start before them, a later end", { minDate: new Date(2026, 10, 11, 12) }, "09 → 15", "18", ["09 → 18"]],
    ["a start before them, an earlier end", { minDate: new Date(2026, 10, 11, 12) }, "09 → 15", "11", ["09 → 11"]],
    [
      "a start before them, two ends",
      { minDate: new Date(2026, 10, 11, 12) },
      "09 → 15",
      "12, 18",
      ["09 → 12", "09 → 18"],
    ],
    ["a start before them alone", { minDate: new Date(2026, 10, 11, 12) }, "09 → -", "18", ["09 → 18"]],
    ["a start on their first day", { minDate: new Date(2026, 10, 11, 12) }, "11 → 15", "18", ["18 → -"]],
    ["an end after them, another start", { maxDate: new Date(2026, 10, 20) }, "15 → 25", "12", ["12 → 25"]],
    ["an end after them alone", { maxDate: new Date(2026, 10, 20) }, "- → 25", "12", ["12 → 25"]],
    ["an end on their last day", { maxDate: new Date(2026, 10, 20, 12) }, "15 → 20", "12", ["12 → -"]],
  ])("keeps an end the calendar does not offer: %s", async (_, control, start, days, steps) => {
    await shown(start, whole, control);
    await pickDates(days);
    expect(told).toEqual(steps);
  });

  it("shows the day picked alone until the other is, in the calendar and on the button", async () => {
    await shown("10 → 15", whole);
    await pickDates("20");
    expect([datesButton().textContent, marked()]).toEqual(["Nov 20, 2026", ["20"]]);
    await pickDates("22");
    expect([datesButton().textContent, marked()]).toEqual(["Nov 20 - 22, 2026", ["20", "21", "22"]]);
  });

  it.each<[string, () => Promise<void>]>([
    [
      "Escape",
      () =>
        act(async () => {
          const escape = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
          calendarDay("2026-11-20").dispatchEvent(escape);
        }),
    ],
    [
      "a press elsewhere",
      () =>
        act(async () => {
          const elsewhere = [...host.querySelectorAll("button")].find((item) => item.textContent === "elsewhere")!;
          for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup"])
            elsewhere.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true }));
          elsewhere.click();
        }),
    ],
    ["its button", () => act(async () => datesButton().click())],
    [
      "the control being taken out of use",
      async () => {
        await shown("10 → 15", whole, { disabled: true });
        await settle();
        await shown("10 → 15", whole, { disabled: false });
      },
    ],
  ])("left with one day picked, by %s: shows the host's range again, and starts anew", async (_, leave) => {
    await shown("10 → 15", whole);
    await pickDates("20");
    await leave();
    await settle();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    // a form has kept the day; a sidebar, a row or a card never took it
    expect(datesButton().textContent).toBe(whole ? "Nov 10 - 15, 2026" : "Nov 20, 2026");
    told = [];
    await pickDates("25");
    expect(told).toEqual([whole ? "25 → -" : "20 → 25"]);
  });
});

it("the button says the days it has after what they are of, one alone too, and nothing more while it has none", async () => {
  await shown("10 → 15", false, { isClearable: true });
  expect(datesButton().getAttribute("aria-label")).toBe("project_cycles.date_range: Nov 10 - 15, 2026");
  await pickDates("12");
  expect(datesButton().getAttribute("aria-label")).toBe("project_cycles.date_range: Nov 12, 2026");
  await click(clearButton());
  expect(datesButton().getAttribute("aria-label")).toBe("project_cycles.date_range");
});

it("drops a day picked alone when the host's range changes meanwhile, and only then", async () => {
  const given = (range: string) =>
    draw(
      <DateRangeDropdown
        buttonVariant="border-with-text"
        mergeDates
        value={{ from: rangeOf(range).from, to: rangeOf(range).to }}
        onSelect={(picked) => void told.push(say(picked))}
      />
    );
  await given("10 → 15");
  await pickDates("20");
  await given("10 → 15");
  expect(datesButton().textContent).toBe("Nov 20, 2026");
  await given("10 → 18");
  expect(datesButton().textContent).toBe("Nov 10 - 18, 2026");
  await pickDates("25");
  expect(told).toEqual(["20 → -", "25 → -"]);
});

const calendar = () => document.querySelector('[role="dialog"]');
/** What the days' button, and the one that clears them, say of themselves: whether they are busy, and take no press. */
const saying = () =>
  [datesButton(), clearButton()!].map((button) => [
    button.disabled,
    button.getAttribute("aria-busy"),
    button.getAttribute("aria-disabled"),
    button.classList.contains("cursor-progress"),
  ]);
it("busy with the range picked last, closes its calendar, keeps the focus and takes no other until it is free", async () => {
  await shown("10 → 15", true, { isClearable: true });
  await pickDates("20, 22");
  await shown("10 → 15", true, { isClearable: true, busy: true });
  await settle();
  expect([calendar(), document.activeElement]).toEqual([null, datesButton()]);
  expect(saying()).toEqual([
    [false, "true", "true", true],
    [false, null, "true", true],
  ]);
  await act(async () => datesButton().click());
  await settle();
  await act(async () => clearButton()!.click());
  expect([calendar(), told]).toEqual([null, ["20 → -", "20 → 22"]]);
  await shown("10 → 15", true, { isClearable: true, busy: false });
  expect(saying()).toEqual([
    [false, "false", null, false],
    [false, null, null, false],
  ]);
  await pickDates("25");
  expect(told.at(-1)).toBe("25 → -");
});

describe("the button that clears the days", () => {
  it("clears both at once, and goes with them", async () => {
    await shown("10 → 15", true, { isClearable: true });
    await click(clearButton());
    expect(told).toEqual(["- → -"]);
    expect([datesButton().textContent, clearButton()]).toEqual([
      "project_cycles.add_dateproject_cycles.add_date",
      null,
    ]);
  });

  it("pressed by keyboard, leaves the focus on the button of the days", async () => {
    await shown("10 → 15", true, { isClearable: true });
    // Tab brings the focus to it, and Enter is its click
    await act(async () => clearButton()!.focus());
    await click(clearButton());
    expect(clearButton()).toBeNull();
    expect(document.activeElement).toBe(datesButton());
  });

  // closing the calendar gives the host's days back, which moves the button from under the pointer pressing it
  it("is not offered beside a day picked alone that the host does not keep, and is again once the calendar is left", async () => {
    await shown("10 → 15", true, { isClearable: true });
    await pickDates("20");
    expect(clearButton()).toBeNull();
    await act(async () => datesButton().click());
    await click(clearButton());
    expect(told).toEqual(["20 → -", "- → -"]);
  });

  it("clears a day picked alone that the host keeps", async () => {
    await shown("10 → 15", false, { isClearable: true });
    await pickDates("20");
    await click(clearButton());
    expect(told).toEqual(["20 → -", "- → -"]);
    expect([marked(), clearButton()]).toEqual([[], null]);
  });

  it("is not offered while the control is out of use, nor by a control that is not to be cleared", async () => {
    await shown("10 → 15", true, { isClearable: true, disabled: true });
    expect(clearButton()).toBeNull();
    await shown("10 → 15", true);
    expect(clearButton()).toBeNull();
  });
});
