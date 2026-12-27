/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// What day it is, as each part of a page that asks hears of it; here it is half a minute to midnight.
import { autorun, computed } from "mobx";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { isDue, isToday, startOfToday, thisMinute } from "./today";

const asking: (() => void)[] = [];
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 9, 15, 23, 59, 30));
});
afterEach(() => {
  while (asking.length) asking.pop()!();
  vi.useRealTimers();
});
/** The answers one who keeps asking is given, the first and each time he is told of another. */
function told<T>(ask: () => T): T[] {
  const answers: T[] = [];
  asking.push(autorun(() => void answers.push(ask())));
  return answers;
}
const minutes = (count: number) => vi.advanceTimersByTime(count * 60_000);

it("tells of a new day within a minute, and of nothing as the minutes of a day go by", () => {
  const answers = told(() => isToday("2026-10-16"));
  minutes(1);
  expect(answers).toEqual([false, true]);
  minutes(23 * 60);
  expect(answers).toEqual([false, true]);
  minutes(60);
  expect(answers).toEqual([false, true, false]);
});

it("tells of a day that came while the computer slept within a minute of its waking", () => {
  const answers = told(() => isToday("2026-10-16"));
  // no timer runs on in the meantime
  vi.setSystemTime(new Date(2026, 9, 16, 9));
  expect(answers).toEqual([false]);
  minutes(1);
  expect(answers).toEqual([false, true]);
});

it("tells of a new day only those whose own answer it changes", () => {
  const due = ["2026-10-15", "2026-10-16", "2026-10-17", null].map((date) => told(() => isDue(date, "started")));
  const over = told(() => isDue("2026-10-16", "completed"));
  const another = told(() => isToday("2026-10-17"));
  minutes(1);
  expect(due).toEqual([[true], [false, true], [false], [false]]);
  expect([over, another]).toEqual([[false], [false]]);
});

it("has one timer however many ask, and none once nobody does", () => {
  expect(vi.getTimerCount()).toBe(0);
  told(() => isToday("2026-10-16"));
  told(() => isDue("2026-10-17", "started"));
  expect(vi.getTimerCount()).toBe(1);
  asking.pop()!();
  expect(vi.getTimerCount()).toBe(1);
  asking.pop()!();
  expect(vi.getTimerCount()).toBe(0);
});

it("gives the day it is to one who asks after nobody has for days", () => {
  told(() => isToday("2026-10-15"));
  asking.pop()!();
  minutes(3 * 24 * 60);
  expect(told(() => isToday("2026-10-18"))).toEqual([true]);
});

it("gives the first moment of today, told of again as the day changes alone", () => {
  const answers = told(() => startOfToday().getTime());
  minutes(24 * 60);
  expect(answers).toEqual([15, 16].map((day) => new Date(2026, 9, day).getTime()));
});

it("goes by the clock when it is asked at another time than while something is drawn", () => {
  const asked = () => [isToday("2026-10-18"), computed(() => startOfToday().getDate()).get()];
  expect(asked()).toEqual([false, 15]);
  minutes(3 * 24 * 60);
  expect(asked()).toEqual([true, 18]);
});

it("goes by the clock as it is for one who begins to ask, whatever others were told last", () => {
  const others = told(() => thisMinute().getDate());
  // set to another day, or gone on while the computer slept
  vi.setSystemTime(new Date(2026, 9, 12, 12));
  expect(told(() => startOfToday().getDate())).toEqual([12]);
  expect(others).toEqual([15]);
  minutes(1);
  expect(others).toEqual([15, 12]);
});
