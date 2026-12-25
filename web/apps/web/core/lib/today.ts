/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { format } from "date-fns";
import { computed } from "mobx";
import { computedFn, now } from "mobx-utils";
import type { StateGroup } from "@nerve/api-client";
import { shouldHighlightIssueDueDate } from "@nerve/utils";

/**
 * The day it is by the browser's calendar, written as nerve writes a day: what a page that stays open knows it by. The
 * clock is looked at each minute rather than once at midnight, as no timer runs on while the computer sleeps, and not at
 * all while nobody asks.
 */
const today = computed(() => format(now(60_000), "yyyy-MM-dd"));

// Whoever asks one of these while being drawn is drawn again as its own answer changes, not as the day does: past
// midnight that is the rows that fall due, not every row.
// They are for what is drawn: in an action, with nothing on the page that asks, the clock may last have been looked at
// days ago.
/** Whether the day is today. */
export const isToday = computedFn((day: string) => day === today.get());
/** Whether a work item's due date is to stand out: its day has come, and the work is not over. */
export const isDue = computedFn((date: string | null, stateGroup: StateGroup | undefined) =>
  shouldHighlightIssueDueDate(date, stateGroup, today.get())
);
