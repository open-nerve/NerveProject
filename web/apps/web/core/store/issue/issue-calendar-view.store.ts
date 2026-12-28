/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observable, action, makeObservable, computed, reaction } from "mobx";
import type { IReactionDisposer } from "mobx";

// helpers
import { computedFn } from "mobx-utils";
import type { ICalendarPayload, ICalendarWeek } from "@nerve/types";
import { EStartOfTheWeek } from "@nerve/types";
import { generateCalendarData } from "@nerve/utils";
import { startOfToday } from "@/lib/today";
// types
import type { IIssueRootStore } from "./root.store";

/** A day of the month the month layout shows, and one of the week the week layout does. */
type ActiveDates = { activeMonthDate: Date; activeWeekDate: Date };

export interface ICalendarStore {
  dispose(): void;
  readonly calendarFilters: ActiveDates;
  /** The months gone to, laid out by their weeks. */
  calendarPayload: ICalendarPayload;

  // action
  updateCalendarFilters: (filters: Partial<ActiveDates>) => void;
  /** Shows today's month and week, and those of the day it then is as the days go by. */
  goToToday: () => void;
  updateCalendarPayload: (date: Date) => void;
  regenerateCalendar: () => void;

  // computed
  allWeeksOfActiveMonth:
    | {
        [weekNumber: string]: ICalendarWeek;
      }
    | undefined;
  allDaysOfActiveWeek: ICalendarWeek | undefined;
  getStartAndEndDate: (layout: "week" | "month") => { startDate: string; endDate: string } | undefined;
}

export class CalendarStore implements ICalendarStore {
  private readonly stopObservingPreference: IReactionDisposer;
  // observables
  /** The month and the week gone to, each on its own; today's until one is. */
  private goneTo: Partial<ActiveDates> = {};
  calendarPayload: ICalendarPayload = {};
  // root store
  rootStore;

  constructor(_rootStore: IIssueRootStore) {
    makeObservable<this, "goneTo" | "todaysMonth">(this, {
      // observables
      goneTo: observable.ref,
      calendarPayload: observable.ref,

      // actions
      updateCalendarFilters: action,
      goToToday: action,
      updateCalendarPayload: action,
      regenerateCalendar: action,

      //computed
      calendarFilters: computed,
      todaysMonth: computed,
      allWeeksOfActiveMonth: computed,
      allDaysOfActiveWeek: computed,
    });

    this.rootStore = _rootStore;

    // Watch for changes in startOfWeek preference and regenerate calendar
    this.stopObservingPreference = reaction(
      () => this.rootStore.rootStore.user.userProfile.data?.start_of_the_week,
      () => {
        // Regenerate calendar when startOfWeek preference changes
        this.regenerateCalendar();
      }
    );
  }

  dispose(): void {
    this.stopObservingPreference();
  }

  get calendarFilters(): ActiveDates {
    const today = startOfToday();
    return { activeMonthDate: today, activeWeekDate: today, ...this.goneTo };
  }

  private get startOfWeek() {
    return this.rootStore.rootStore.user.userProfile.data?.start_of_the_week ?? EStartOfTheWeek.SUNDAY;
  }

  /** Today's month laid out, which nobody has to go to. */
  private get todaysMonth(): ICalendarPayload {
    return generateCalendarData(null, startOfToday(), this.startOfWeek);
  }

  /** The weeks of the date's month: undefined of a month neither gone to nor today's. */
  private weeksOf(date: Date) {
    const [year, month] = [`y-${date.getFullYear()}`, `m-${date.getMonth()}`];
    return this.calendarPayload[year]?.[month] ?? this.todaysMonth[year]?.[month];
  }

  get allWeeksOfActiveMonth() {
    const weeks = this.weeksOf(this.calendarFilters.activeMonthDate);

    // If no weeks exist, return undefined
    if (!weeks) return undefined;

    // Create a new object to store the reordered weeks
    const reorderedWeeks: { [weekNumber: string]: ICalendarWeek } = {};

    // Get all week numbers and sort them
    const weekNumbers = Object.keys(weeks).map((key) => parseInt(key.replace("w-", "")));
    weekNumbers.sort((a, b) => a - b);

    // Reorder weeks based on start_of_week
    weekNumbers.forEach((weekNumber) => {
      const weekKey = `w-${weekNumber}`;
      reorderedWeeks[weekKey] = weeks[weekKey];
    });

    return reorderedWeeks;
  }

  get allDaysOfActiveWeek() {
    const { activeWeekDate } = this.calendarFilters;
    const dayOfMonth = activeWeekDate.getDate();
    const monthData = this.weeksOf(activeWeekDate);
    if (!monthData) return undefined;

    // Calculate firstDayOfMonth offset (same logic as calendar generation)
    const firstDayOfMonthRaw = new Date(activeWeekDate.getFullYear(), activeWeekDate.getMonth(), 1).getDay();
    const firstDayOfMonth = (firstDayOfMonthRaw - this.startOfWeek + 7) % 7;

    // Calculate which sequential week this date falls into
    const weekIndex = Math.floor((dayOfMonth - 1 + firstDayOfMonth) / 7);

    const weekKey = `w-${weekIndex}`;
    if (!(weekKey in monthData)) {
      return undefined;
    }
    return monthData[weekKey];
  }

  getStartAndEndDate = computedFn((layout: "week" | "month") => {
    switch (layout) {
      case "week": {
        if (!this.allDaysOfActiveWeek) return;
        const dates = Object.keys(this.allDaysOfActiveWeek);
        return { startDate: dates[0], endDate: dates[dates.length - 1] };
      }
      case "month": {
        if (!this.allWeeksOfActiveMonth) return;
        const weeks = Object.keys(this.allWeeksOfActiveMonth);
        const firstWeekDates = Object.keys(this.allWeeksOfActiveMonth[weeks[0]]);
        const lastWeekDates = Object.keys(this.allWeeksOfActiveMonth[weeks[weeks.length - 1]]);

        return { startDate: firstWeekDates[0], endDate: lastWeekDates[lastWeekDates.length - 1] };
      }
    }
  });

  updateCalendarFilters = (filters: Partial<ActiveDates>) => {
    const date = filters.activeMonthDate ?? filters.activeWeekDate;
    if (date) this.updateCalendarPayload(date);
    this.goneTo = { ...this.goneTo, ...filters };
  };

  goToToday = () => {
    this.goneTo = {};
  };

  updateCalendarPayload = (date: Date) => {
    this.calendarPayload = generateCalendarData(this.calendarPayload, new Date(date), this.startOfWeek);
  };

  /**
   * Force complete regeneration of calendar data
   * This should be called when startOfWeek preference changes
   */
  regenerateCalendar = () => {
    const { activeMonthDate, activeWeekDate } = this.calendarFilters;

    // Force complete regeneration by passing null to clear all cached data
    const newCalendarPayload = generateCalendarData(null, activeMonthDate, this.startOfWeek);
    // Month and week navigation retain independent dates; both need the new week boundary.
    generateCalendarData(newCalendarPayload, activeWeekDate, this.startOfWeek);
    this.calendarPayload = newCalendarPayload;
  };
}
