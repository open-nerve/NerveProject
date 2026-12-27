/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { differenceInCalendarDays } from "date-fns/differenceInCalendarDays";
// nerve imports
import type { TDatePreset } from "@nerve/constants";
import { DATE_PRESET_DAYS } from "@nerve/constants";
// local imports
import { getDate } from "./datetime";

/**
 * @description calculates the total number of filters applied
 * @param {T} filters
 * @returns {number}
 */
export const calculateTotalFilters = <T>(filters: T): number =>
  filters && Object.keys(filters).length > 0
    ? Object.keys(filters)
        .map((key) => {
          const value = filters[key as keyof T];
          if (value === null) return 0;
          if (Array.isArray(value)) return value.length;
          if (typeof value === "boolean") return value ? 1 : 0;
          return 0;
        })
        .reduce((curr, prev) => curr + prev, 0)
    : 0;

/**
 * @description checks if the date satisfies the filter
 * @param {Date} date
 * @param {string} filter
 * @param {Date} today any moment of the day it is
 * @returns {boolean}
 */
export const satisfiesDateFilter = (date: Date, filter: string, today: Date): boolean => {
  const [value, operator, from] = filter.split(";");

  const differenceInDays = differenceInCalendarDays(date, today);

  if (operator === "custom" && from === "custom") {
    const days: readonly [number, number] | undefined = DATE_PRESET_DAYS[value as TDatePreset];
    return !!days && -differenceInDays <= days[0] && -differenceInDays >= days[1];
  }

  const customDay = from ? undefined : getDate(value);
  if (customDay) {
    // By the calendar day, itself included: date may be any moment of it.
    const daysAfterIt = differenceInCalendarDays(date, customDay);
    if (operator === "after") return daysAfterIt >= 0;
    if (operator === "before") return daysAfterIt <= 0;
  }

  if (from === "fromnow") {
    if (operator === "before") {
      if (value === "1_weeks") return differenceInDays <= -7;
      if (value === "2_weeks") return differenceInDays <= -14;
      if (value === "1_months") return differenceInDays <= -30;
    }

    if (operator === "after") {
      if (value === "1_weeks") return differenceInDays >= 7;
      if (value === "2_weeks") return differenceInDays >= 14;
      if (value === "1_months") return differenceInDays >= 30;
      if (value === "2_months") return differenceInDays >= 60;
    }
  }

  return false;
};
