/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { format, startOfDay } from "date-fns";
import { comparer, createAtom } from "mobx";
import { computedFn } from "mobx-utils";
import type { StateGroup } from "@nerve/api-client";
import { shouldHighlightIssueDueDate } from "@nerve/utils";

/** The minute it is, counted from 1970. A day begins with one wherever the browser is. */
const minute = () => Math.floor(Date.now() / 60_000);
/** The minute all who ask were last told of. */
let told: number;
/** Tells all who ask that time has gone by; nobody twice of the same minute. */
function tell() {
  if (told === minute()) return;
  told = minute();
  clock.reportChanged();
}
let looking: ReturnType<typeof setInterval>;
const clock = createAtom(
  "clock",
  () => {
    told = minute();
    looking = setInterval(tell, 60_000);
  },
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

/**
 * What answers by the moment it is given: whoever asks while being drawn is drawn again as its own answer changes, not
 * as the minute or the day does: past midnight that is the rows that fall due, not every row. One who asks before the
 * others were told that time has gone by is answered by the clock all the same, and they are told at once after him.
 */
export function byTheClock<Asked extends unknown[], Answer>(answer: (now: Date, ...asked: Asked) => Answer) {
  const followed = computedFn((...asked: Asked) => answer(thisMinute(), ...asked), { equals: comparer.structural });
  return (...asked: Asked): Answer => {
    const last = followed(...asked);
    if (told === minute()) return last;
    // after him: he may be being drawn, and React lets no part have another drawn meanwhile
    queueMicrotask(tell);
    return answer(new Date(), ...asked);
  };
}

/** The day by the browser's calendar, written as nerve writes a day: what a page that stays open knows it by. */
const dayOf = (now: Date) => format(now, "yyyy-MM-dd");
/** The first moment of today. */
export const startOfToday = byTheClock((now) => startOfDay(now));
/** Whether the day is today. */
export const isToday = byTheClock((now, day: string) => day === dayOf(now));
/** Whether that moment has come. */
export const hasCome = byTheClock((now, moment: string) => new Date(moment) <= now);
/** Whether a work item's due date is to stand out: its day has come, and the work is not over. */
export const isDue = byTheClock((now, date: string | null, stateGroup: StateGroup | undefined) =>
  shouldHighlightIssueDueDate(date, stateGroup, dayOf(now))
);
