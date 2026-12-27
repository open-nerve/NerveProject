/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import * as React from "react";
import { DayPicker, labelDayButton } from "react-day-picker";
import { enUS, zhCN } from "react-day-picker/locale";
import { ChevronLeftOutline } from "@makeplane/propel/icons";
import { useTranslation } from "@nerve/i18n";
import { renderMonth } from "@nerve/utils";

import { cn } from "../utils";

type CalendarProps = React.ComponentProps<typeof DayPicker> & {
  /**
   * The day the account's weeks begin on, undefined until it is read. Left out, the language would decide it, against
   * the account's other calendars.
   */
  weekStartsOn: React.ComponentProps<typeof DayPicker>["weekStartsOn"];
};

/** The calendar's months and days in the page's language, and what a screen reader reads of it: react-day-picker's own is English. */
function useCalendarLanguage(): Pick<CalendarProps, "locale" | "labels"> {
  const { t, language } = useTranslation();
  return {
    locale: language === "zh-CN" ? zhCN : enUS,
    labels: {
      labelPrevious: () => t("date_picker.previous_month"),
      labelNext: () => t("date_picker.next_month"),
      labelMonthDropdown: () => t("date_picker.choose_month"),
      labelYearDropdown: () => t("date_picker.choose_year"),
      labelGrid: (month) => renderMonth(month, language),
      labelDayButton: (date, modifiers, options, dateLib) => {
        const day = labelDayButton(date, { ...modifiers, today: false, selected: false }, options, dateLib);
        const named = modifiers.today ? t("date_picker.today", { day }) : day;
        return modifiers.selected ? t("date_picker.selected", { day: named }) : named;
      },
    },
  };
}

export function Calendar({ className, showOutsideDays = true, ...props }: CalendarProps) {
  const inLanguage = useCalendarLanguage();
  const currentYear = new Date().getFullYear();
  const thirtyYearsAgoFirstDay = new Date(currentYear - 30, 0, 1);
  const thirtyYearsFromNowFirstDay = new Date(currentYear + 30, 11, 31);

  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      className={cn("p-3", className)}
      components={{
        Chevron: ({ className: chevronClassName, ...chevronProps }) => (
          <ChevronLeftOutline
            className={cn(
              "size-4",
              { "rotate-180": chevronProps.orientation === "right", "-rotate-90": chevronProps.orientation === "down" },
              chevronClassName
            )}
            {...chevronProps}
          />
        ),
      }}
      startMonth={thirtyYearsAgoFirstDay}
      endMonth={thirtyYearsFromNowFirstDay}
      {...inLanguage}
      {...props}
    />
  );
}
