/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";

// What the tests of a date range's control (date-range.tsx) and of its hosts do with the real one, as a person would:
// open its calendar by its button, pick days in it, clear its days. A test file that mounts it says the day a week
// starts on (useUserProfile of @/hooks/store/user).

/** The button of the control labelled label, whatever days it says after that, which opens its calendar. */
export function datesButton(label = "project_cycles.date_range", within: ParentNode = document) {
  const button = within.querySelector<HTMLButtonElement>(
    `button[aria-label="${label}"], button[aria-label^="${label}: "]`
  );
  if (!button) throw new Error(`No date range is labelled ${label}`);
  return button;
}

/** Whether the control takes another range: not out of use, nor busy with the one picked last. */
export const takesDays = (label?: string, within?: ParentNode) => {
  const button = datesButton(label, within);
  return !button.disabled && button.getAttribute("aria-disabled") !== "true";
};

/** The button that clears the control's days, when the control shows one. */
export const clearButton = (label = "project_cycles.date_range", within: ParentNode = document) =>
  within.querySelector<HTMLButtonElement>(`button[aria-label="common.clear_date: ${label}"]`);

/** A day of the open calendar, by its date ("2026-11-16"). */
export function calendarDay(date: string) {
  const day = document.querySelector<HTMLButtonElement>(`[data-day="${date}"] button`);
  if (!day) throw new Error(`No calendar shows ${date}`);
  return day;
}

/** Presses days one after the other in the calendar of the control's button, opened first unless it is open. */
export async function pickDays(button: HTMLButtonElement, ...dates: string[]) {
  if (button.getAttribute("aria-expanded") !== "true") await act(async () => button.click());
  // oxlint-disable-next-line no-await-in-loop -- a day is pressed once the one before is shown
  for (const date of dates) await act(async () => calendarDay(date).click());
}
