/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { differenceInCalendarDays, format, formatDistanceToNow, isValid, parseISO } from "date-fns";
import { enUS } from "date-fns/locale/en-US";
import { zhCN } from "date-fns/locale/zh-CN";

// What people read of a date is in the page's language, which the caller gives (useTranslation's language): what shows
// it is then drawn again as the language changes. What nerve reads (renderFormattedPayloadDate) is in none.

/** The two sides of a range: its first date's and its last's. */
type RangeFormat = readonly [first: string, last: string];

/**
 * How a language writes dates, in date-fns's tokens: a day, with its year, as a heading and without its year; a month,
 * and its first day; and the ranges of two days and of two months, by what the two share, which is said once.
 */
interface Writing {
  readonly locale: typeof enUS;
  readonly day: string;
  readonly longDay: string;
  readonly dayOfYear: string;
  readonly month: string;
  readonly monthStart: string;
  readonly days: { readonly sameMonth: RangeFormat; readonly sameYear: RangeFormat };
  readonly months: { readonly sameYear: RangeFormat; readonly apart: RangeFormat };
}

const ENGLISH: Writing = {
  locale: enUS,
  day: "MMM dd, yyyy",
  longDay: "d MMMM, yyyy",
  dayOfYear: "MMM dd",
  month: "MMMM yyyy",
  monthStart: "MMM d",
  days: { sameMonth: ["MMM dd", "dd, yyyy"], sameYear: ["MMM dd", "MMM dd, yyyy"] },
  months: { sameYear: ["MMM", "MMM yyyy"], apart: ["MMM yyyy", "MMM yyyy"] },
};
const CHINESE: Writing = {
  locale: zhCN,
  day: "yyyy年M月d日",
  longDay: "yyyy年M月d日",
  dayOfYear: "M月d日",
  month: "yyyy年M月",
  monthStart: "M月d日",
  days: { sameMonth: ["yyyy年M月d日", "d日"], sameYear: ["yyyy年M月d日", "M月d日"] },
  months: { sameYear: ["yyyy年M月", "M月"], apart: ["yyyy年M月", "yyyy年M月"] },
};
const writingOf = (language: string): Writing => (language === "zh-CN" ? CHINESE : ENGLISH);

const write = (date: Date, tokens: string, { locale }: Writing) => format(date, tokens, { locale });
const writeRange = (first: Date, last: Date, [from, to]: RangeFormat, writing: Writing) =>
  `${write(first, from, writing)} - ${write(last, to, writing)}`;

/** A day, "Jan 01, 2024" or "2024年1月1日", of a calendar day or of a moment in the browser's zone; none of no date. */
export const renderFormattedDate = (date: string | Date | undefined | null, language: string): string | undefined => {
  const parsedDate = getDate(date);
  if (!parsedDate || !isValid(parsedDate)) return undefined;
  const writing = writingOf(language);
  return write(parsedDate, writing.day, writing);
};

/** A day without its year, "Jan 01" or "1月1日"; "" of no date. */
export const renderFormattedDateWithoutYear = (date: string | Date, language: string): string => {
  const parsedDate = getDate(date);
  if (!parsedDate || !isValid(parsedDate)) return "";
  const writing = writingOf(language);
  return write(parsedDate, writing.dayOfYear, writing);
};

/** A day as a heading says it, "1 January, 2024" or "2024年1月1日". */
export const renderLongDate = (date: Date, language: string): string => {
  const writing = writingOf(language);
  return write(date, writing.longDay, writing);
};

/** A month of a year, "December 2026" or "2026年12月". */
export const renderMonth = (date: Date, language: string): string => {
  const writing = writingOf(language);
  return write(date, writing.month, writing);
};

/** The first day of a month as a calendar marks it, "Dec 1" or "12月1日". */
export const renderMonthStart = (date: Date, language: string): string => {
  const writing = writingOf(language);
  return write(date, writing.monthStart, writing);
};

/** The short name of a month, 0 for January: "Jan" or "1月". */
export const renderMonthName = (month: number, language: string): string =>
  write(new Date(2026, month, 1), "MMM", writingOf(language));

/** The short name of a day of the week, 0 for Sunday: "Sun" or "周日". */
export const renderWeekdayName = (weekday: number, language: string): string =>
  // 4 January 2026 is a Sunday
  write(new Date(2026, 0, 4 + weekday), "EEE", writingOf(language));

/**
 * @returns {string | null} formatted date in the format of yyyy-mm-dd to be used in payload
 * @description Returns date in the formatted format to be used in payload
 * @param {Date | string} date
 * @example renderFormattedPayloadDate("Jan 01, 20224") // "2024-01-01"
 */
export const renderFormattedPayloadDate = (date: Date | string | undefined | null): string | undefined => {
  // Parse the date to check if it is valid
  const parsedDate = getDate(date);
  // return if undefined
  if (!parsedDate) return;
  // Check if the parsed date is valid before formatting
  if (!isValid(parsedDate)) return; // Return null for invalid dates
  // Format the date in payload format (yyyy-mm-dd)
  const formattedDate = format(parsedDate, "yyyy-MM-dd");
  return formattedDate;
};

// Format Time Helpers
/** The local clock as the page's language writes it, including its 12- or 24-hour convention. */
export const renderLocalTime = (moment: Date, language: string): string =>
  new Intl.DateTimeFormat(language, { hour: "numeric", minute: "2-digit" }).format(moment);

/** The date and 24-hour clock in the account's time zone, or the browser's zone when unset. */
export function renderZonedDayTime(moment: Date, language: string, zone?: string | null) {
  const timeZone = zone || undefined;
  const day = new Intl.DateTimeFormat(language, { timeZone, weekday: "long", month: "short", day: "numeric" }).format(
    moment
  );
  const time = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    hour: "2-digit",
    minute: "2-digit",
  }).format(moment);
  return { day, time, hour: Number(time.slice(0, 2)) };
}

/** The time of a moment in the browser's zone, "13:00"; "" of no date. */
export const renderFormattedTime = (date: string | Date): string => {
  const parsedDate = new Date(date);
  return isValid(parsedDate) ? format(parsedDate, "HH:mm") : "";
};

/**
 * A moment by its day and time: "2026年12月27日 19:30" in Chinese; in English as the browser writes it, by the person's
 * own region. "" of no date.
 */
export const renderMoment = (date: string | Date, language: string): string => {
  const parsedDate = new Date(date);
  if (!isValid(parsedDate)) return "";
  if (language !== "zh-CN") return parsedDate.toLocaleString();
  return `${renderFormattedDate(parsedDate, language)} ${renderFormattedTime(parsedDate)}`;
};

// Date Difference Helpers
/**
 * How many days are left until date, a calendar day or a moment: the days of the browser's calendar from today, any
 * moment of it, to its day, whatever the hour now or then; 1 for any time tomorrow, 0 for later today. None without a
 * date.
 */
export const findHowManyDaysLeft = (date: Date | string | undefined | null, today: Date): number | undefined => {
  const parsedDate = getDate(date);
  if (!parsedDate || !isValid(parsedDate)) return undefined;
  return differenceInCalendarDays(parsedDate, today);
};

// Time Difference Helpers
/** How long ago a moment was, "1 year ago" or "1 年前"; "" of none. */
export const calculateTimeAgo = (time: string | number | Date | null, language: string): string => {
  if (!time) return "";
  const parsedTime = typeof time === "string" || typeof time === "number" ? parseISO(String(time)) : time;
  return formatDistanceToNow(parsedTime, { addSuffix: true, locale: writingOf(language).locale });
};

/**
 * What a text of nerve's, or a day picked in a calendar, is in the browser's zone. A calendar day, "YYYY-MM-DD", belongs
 * to no zone: it is that day's local midnight (new Date would take UTC's, the evening before in a zone west of it). A
 * text with a time is a moment, read as one, so its day is that of the hour renderFormattedTime shows. A Date is given
 * back as it is.
 */
export const getDate = (date: string | Date | undefined | null): Date | undefined => {
  if (!date) return undefined;
  if (typeof date !== "string") return date;
  if (!isInDateFormat(date)) return new Date(date);

  const [year, month, day] = date.split("-").map(Number);
  // The numeric Date constructor remaps years 0–99 to 1900–1999. API dates keep their literal year.
  const parsed = new Date(0);
  parsed.setFullYear(year, month - 1, day);
  parsed.setHours(0, 0, 0, 0);
  return parsed;
};

export const isInDateFormat = (date: string) => {
  const datePattern = /^\d{4}-\d{2}-\d{2}$/;
  return datePattern.test(date);
};

/**
 * returns the date string in ISO format regardless of the timezone in input date string
 * @param dateString
 * @returns
 */
export const convertToISODateString = (dateString: string | undefined) => {
  if (!dateString) return dateString;

  const date = new Date(dateString);
  return date.toISOString();
};

/**
 * Processes relative date strings like "1_weeks", "2_months" etc and returns a Date
 * @param value The relative date string (e.g., "1_weeks", "2_months")
 * @returns Date object representing the calculated date
 */
const processRelativeDate = (value: string): Date => {
  const [amountStr, unit] = value.split("_");
  const amount = parseInt(amountStr, 10);
  if (isNaN(amount)) {
    throw new Error(`Invalid relative amount: ${amountStr}`);
  }
  const date = new Date();

  switch (unit) {
    case "days":
      date.setDate(date.getDate() + amount);
      break;
    case "weeks":
      date.setDate(date.getDate() + amount * 7);
      break;
    case "months":
      date.setMonth(date.getMonth() + amount);
      break;
    default:
      throw new Error(`Unsupported time unit: ${unit}`);
  }

  return date;
};

/**
 * Parses a date filter string and returns the comparison type and date
 * @param filterValue The date filter string (e.g., "1_weeks;after;fromnow" or "2024-12-01;after")
 * @returns Object containing the comparison type and target date
 */
export const parseDateFilter = (filterValue: string): { type: "after" | "before"; date: Date } => {
  const parts = filterValue.split(";");
  const dateStr = parts[0];
  const type = parts[1] as "after" | "before";

  let date: Date;
  if (dateStr.includes("_")) {
    // Handle relative dates (e.g., "1_weeks;after;fromnow")
    date = processRelativeDate(dateStr);
  } else {
    // Handle absolute dates (e.g., "2024-12-01;after")
    date = getDate(dateStr) ?? new Date(NaN);
  }

  return { type, date };
};

/**
 * Checks if a date meets the filter criteria
 * @param dateToCheck The date to check
 * @param filterDate The filter date to compare against
 * @param type The type of comparison ('after' or 'before')
 * @returns boolean indicating if the date meets the criteria
 */
export const checkDateCriteria = (dateToCheck: Date | null, filterDate: Date, type: "after" | "before"): boolean => {
  if (!dateToCheck) return false;

  const checkDate = new Date(dateToCheck);
  const normalizedCheck = new Date(checkDate.setHours(0, 0, 0, 0));
  const normalizedFilter = new Date(filterDate.getTime());
  normalizedFilter.setHours(0, 0, 0, 0);

  return type === "after" ? normalizedCheck >= normalizedFilter : normalizedCheck <= normalizedFilter;
};

const inSameYear = (first: Date, last: Date) => first.getFullYear() === last.getFullYear();
const inSameMonth = (first: Date, last: Date) => inSameYear(first, last) && first.getMonth() === last.getMonth();

/**
 * A range of days, what its two share said once: "Jan 24 - 28, 2025", "Jan 24 - Feb 06, 2025", "Dec 28, 2024 - Jan 04,
 * 2025"; the one day when the other is not there, "" when neither is.
 */
export const formatDateRange = (
  startDate: Date | null | undefined,
  endDate: Date | null | undefined,
  language: string
): string => {
  if (!startDate || !endDate) return renderFormattedDate(startDate ?? endDate, language) ?? "";
  const writing = writingOf(language);
  const { sameMonth, sameYear } = writing.days;
  const range: RangeFormat = inSameMonth(startDate, endDate)
    ? sameMonth
    : inSameYear(startDate, endDate)
      ? sameYear
      : [writing.day, writing.day];
  return writeRange(startDate, endDate, range, writing);
};

/** The month of the days from first to last, or the two they are in: "December 2026", "Nov - Dec 2026". */
export const formatMonthRange = (first: Date, last: Date, language: string): string => {
  if (inSameMonth(first, last)) return renderMonth(first, language);
  const writing = writingOf(language);
  return writeRange(first, last, inSameYear(first, last) ? writing.months.sameYear : writing.months.apart, writing);
};
