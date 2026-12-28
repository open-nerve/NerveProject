/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useState } from "react";
import type { Placement } from "@popperjs/core";
import { differenceInCalendarDays } from "date-fns";
import { observer } from "mobx-react";
import { ArrowNarrowRightOutline, CalendarOutline, DueDateOutline } from "@makeplane/propel/icons";
// nerve imports
import { useTranslation } from "@nerve/i18n";
// ui
import type { DateRange, Matcher } from "@nerve/propel/calendar";
import { Calendar } from "@nerve/propel/calendar";
import { formatDateRange, renderFormattedDate } from "@nerve/utils";
// hooks
import { useUserProfile } from "@/hooks/store/user";
// local imports
import { DropdownButton } from "./buttons";
import { DatePopover } from "./date-popover";
import { MergedDateDisplay } from "./merged-date";
import type { TButtonVariants } from "./types";

type Props = {
  /** A range picked here is on its way: no other is taken until it is there (DatePopover). */
  busy?: boolean;
  buttonClassName?: string;
  buttonContainerClassName?: string;
  buttonVariant: TButtonVariants;
  className?: string;
  clearIconClassName?: string;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
  hideIcon?: {
    from?: boolean;
    to?: boolean;
  };
  isClearable?: boolean;
  mergeDates?: boolean;
  minDate?: Date;
  maxDate?: Date;
  /**
   * Told the range after each day picked: one day alone (from) until the other is picked, then both; neither once
   * cleared. A host that takes whole ranges alone leaves the half: the control shows it, until the calendar closes.
   */
  onSelect?: (range: DateRange) => void;
  placeholder?: {
    from?: string;
    to?: string;
  };
  placement?: Placement;
  showTooltip?: boolean;
  tabIndex?: number;
  value: {
    from: Date | undefined;
    to: Date | undefined;
  };
  renderPlaceholder?: boolean;
  customTooltipContent?: string;
  customTooltipHeading?: string;
  defaultOpen?: boolean;
  renderInPortal?: boolean;
};

/**
 * The end of a range that stays as a day is picked, the day becoming the other: an end the calendar does not offer,
 * which no pick could give back (the start of a cycle in progress, whose calendar starts today), or the only end there
 * is. None once the range has both: the day starts another.
 */
function keptEnd({ from, to }: DateRange, minDate?: Date, maxDate?: Date): Date | undefined {
  if (from && minDate && differenceInCalendarDays(from, minDate) < 0) return from;
  if (to && maxDate && differenceInCalendarDays(to, maxDate) > 0) return to;
  return from && to ? undefined : (from ?? to);
}

/**
 * A range of days, picked in its calendar in two steps of the control's own: react-day-picker's end a range at once,
 * the first day being both its ends, and empty it as that day is picked again.
 */
export const DateRangeDropdown = observer(function DateRangeDropdown(props: Props) {
  const { t, language } = useTranslation();
  const {
    busy = false,
    buttonClassName,
    buttonContainerClassName,
    buttonVariant,
    className,
    clearIconClassName,
    disabled = false,
    invalid,
    describedBy,
    hideIcon = {
      from: true,
      to: true,
    },
    isClearable = false,
    mergeDates,
    minDate,
    maxDate,
    onSelect,
    placeholder = {
      from: t("project_cycles.add_date"),
      to: t("project_cycles.add_date"),
    },
    placement,
    showTooltip = false,
    tabIndex,
    value,
    renderPlaceholder = true,
    customTooltipContent,
    customTooltipHeading,
    defaultOpen = false,
    renderInPortal = false,
  } = props;
  const closed = disabled || busy;
  const [isOpen, setIsOpen] = useState(defaultOpen && !closed);
  // the first day of a range while the calendar waits for the other
  const [firstDay, setFirstDay] = useState<Date>();
  const { data } = useUserProfile();
  const startOfWeek = data?.start_of_the_week;
  const dateRange: DateRange = firstDay ? { from: firstDay } : value;
  const label = customTooltipHeading ?? t("project_cycles.date_range");
  const show = (open: boolean) => {
    setIsOpen(open);
    setFirstDay(undefined);
  };
  useEffect(() => {
    if (closed) show(false);
  }, [closed]);
  // the host's range, once it is another one, ends the range being picked
  const hostRange = `${value.from?.getTime()} ${value.to?.getTime()}`;
  useEffect(() => setFirstDay(undefined), [hostRange]);

  const pick = (day: Date) => {
    const kept = keptEnd(dateRange, minDate, maxDate);
    setFirstDay(kept ? undefined : day);
    if (!kept) onSelect?.({ from: day, to: undefined });
    else onSelect?.(day < kept ? { from: day, to: kept } : { from: kept, to: day });
  };

  const disabledDays: Matcher[] = [];
  if (minDate) disabledDays.push({ before: minDate });
  if (maxDate) disabledDays.push({ after: maxDate });

  // the host's days, not a first day it has not kept: that one is dropped as the calendar closes, on the press itself
  const canClear = isClearable && !firstDay && (value.from || value.to);

  return (
    <DatePopover
      label={label}
      days={formatDateRange(dateRange.from, dateRange.to, language)}
      isOpen={isOpen}
      setIsOpen={show}
      onClear={canClear ? () => onSelect?.({ from: undefined, to: undefined }) : undefined}
      clearIconClassName={clearIconClassName}
      className={className}
      buttonContainerClassName={buttonContainerClassName}
      panelClassName="border-subtle-1"
      inPlace={!renderInPortal}
      placement={placement}
      tabIndex={tabIndex}
      disabled={disabled}
      busy={busy}
      invalid={invalid}
      describedBy={describedBy}
      button={
        <DropdownButton
          className={buttonClassName}
          isActive={isOpen}
          tooltipHeading={label}
          tooltipContent={
            customTooltipContent ??
            `${dateRange.from ? renderFormattedDate(dateRange.from, language) : ""}${
              dateRange.from && dateRange.to ? " - " : ""
            }${dateRange.to ? renderFormattedDate(dateRange.to, language) : ""}`
          }
          showTooltip={showTooltip}
          variant={buttonVariant}
        >
          {mergeDates ? (
            // Merged date display
            <div className="flex w-full items-center gap-1.5">
              {!hideIcon.from && <CalendarOutline className="h-3 w-3 flex-shrink-0" />}
              {dateRange.from || dateRange.to ? (
                <MergedDateDisplay
                  startDate={dateRange.from}
                  endDate={dateRange.to}
                  className="flex-grow truncate text-11"
                />
              ) : (
                renderPlaceholder && (
                  <>
                    <span className="text-placeholder">{placeholder.from}</span>
                    {placeholder.from && placeholder.to && (
                      <ArrowNarrowRightOutline className="h-3 w-3 flex-shrink-0 text-placeholder" />
                    )}
                    <span className="text-placeholder">{placeholder.to}</span>
                  </>
                )
              )}
            </div>
          ) : (
            // Original separate date display
            <>
              <span className="flex h-full flex-grow items-center justify-center gap-1 rounded-xs">
                {!hideIcon.from && <CalendarOutline className="h-3 w-3 flex-shrink-0" />}
                {dateRange.from
                  ? renderFormattedDate(dateRange.from, language)
                  : renderPlaceholder
                    ? placeholder.from
                    : ""}
              </span>
              <ArrowNarrowRightOutline className="h-3 w-3 flex-shrink-0" />
              <span className="flex h-full flex-grow items-center justify-center gap-1 rounded-xs">
                {!hideIcon.to && <DueDateOutline className="h-3 w-3 flex-shrink-0" />}
                {dateRange.to ? renderFormattedDate(dateRange.to, language) : renderPlaceholder ? placeholder.to : ""}
              </span>
            </>
          )}
        </DropdownButton>
      }
    >
      <Calendar
        className="rounded-md border border-subtle p-3 text-12"
        captionLayout="dropdown"
        selected={dateRange}
        defaultMonth={dateRange.from ?? dateRange.to}
        onSelect={(_, day) => pick(day)}
        mode="range"
        disabled={disabledDays}
        showOutsideDays
        fixedWeeks
        weekStartsOn={startOfWeek}
        initialFocus
      />
    </DatePopover>
  );
});
