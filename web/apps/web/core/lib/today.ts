/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { format, startOfDay } from "date-fns";
import { comparer, createAtom } from "mobx";
import { computedFn } from "mobx-utils";
import type { StateGroup } from "@nerve/api-client";
import { shouldHighlightIssueDueDate } from "@nerve/utils";

let looking: ReturnType<typeof setInterval>;
const clock = createAtom(
  "clock",
  () => (looking = setInterval(() => clock.reportChanged(), 60_000)),
  () => clearInterval(looking)
);
/**
 * The moment it is; whoever asks while being drawn is drawn again a minute later. The clock is looked at each minute
 * rather than once at midnight, as no timer runs on while the computer sleeps, and not at all while nobody asks.
 */
export const thisMinute = (): Date => {
  clock.reportObserved();
  return new Date();
};

// Whoever asks one of these while being drawn is drawn again as its own answer changes, not as the minute or the day
// does: past midnight that is the rows that fall due, not every row. One who asks at another time is told at once.
/** The day it is by the browser's calendar, written as nerve writes a day: what a page that stays open knows it by. */
const today = computedFn(() => format(thisMinute(), "yyyy-MM-dd"));
/** The first moment of today. */
export const startOfToday = computedFn((): Date => startOfDay(thisMinute()), { equals: comparer.structural });
/** Whether the day is today. */
export const isToday = computedFn((day: string) => day === today());
/** Whether a work item's due date is to stand out: its day has come, and the work is not over. */
export const isDue = computedFn((date: string | null, stateGroup: StateGroup | undefined) =>
  shouldHighlightIssueDueDate(date, stateGroup, today())
);
