/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import React, { useEffect, useRef, useState } from "react";
import type { Placement } from "@popperjs/core";
import { differenceInCalendarDays } from "date-fns";
import { observer } from "mobx-react";
import { ArrowNarrowRightOutline, CalendarOutline, CloseOutline, DueDateOutline } from "@makeplane/propel/icons";
import { Popover } from "@nerve/propel/popover";
// nerve imports
import { useTranslation } from "@nerve/i18n";
// ui
import type { DateRange, Matcher } from "@nerve/propel/calendar";
import { Calendar } from "@nerve/propel/calendar";
import { cn, renderFormattedDate, isComposing } from "@nerve/utils";
// hooks
import { useUserProfile } from "@/hooks/store/user";
// components
import { DropdownButton } from "./buttons";
import { MergedDateDisplay } from "./merged-date";
// types
import type { TButtonVariants } from "./types";

type Props = {
  /**
   * A range picked here is on its way: no other is taken until it is there. The buttons say so by aria-disabled and by
   * their pointer, never the native disabled, which would take the focus from them.
   */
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
  renderByDefault?: boolean;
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
    clearIconClassName = "",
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
    renderByDefault = true,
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
  const returnFocus = useRef(true);
  const trigger = useRef<HTMLButtonElement>(null);
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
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
  const canClear = isClearable && !disabled && !firstDay && (value.from || value.to);

  const comboButton = (
    <Popover.Button
      ref={trigger}
      aria-busy={busy}
      aria-disabled={busy || undefined}
      aria-label={label}
      aria-invalid={invalid}
      aria-describedby={describedBy}
      tabIndex={tabIndex}
      type="button"
      className={cn(
        // the keyboard's ring inside its edge, as the selects' (issues/select/base.tsx, @nerve/ui's CustomSearchSelect)
        "clickable block h-full max-w-full rounded-sm focus-visible:outline-1 focus-visible:-outline-offset-1 focus-visible:outline-accent-strong",
        disabled ? "cursor-not-allowed text-secondary" : busy ? "cursor-progress" : "cursor-pointer",
        buttonContainerClassName
      )}
      disabled={disabled}
    >
      <DropdownButton
        presentation
        className={buttonClassName}
        isActive={isOpen}
        tooltipHeading={customTooltipHeading ?? t("project_cycles.date_range")}
        tooltipContent={
          customTooltipContent ??
          `${dateRange.from ? renderFormattedDate(dateRange.from, language) : ""}${
            dateRange.from && dateRange.to ? " - " : ""
          }${dateRange.to ? renderFormattedDate(dateRange.to, language) : ""}`
        }
        showTooltip={showTooltip}
        variant={buttonVariant}
        renderToolTipByDefault={renderByDefault}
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
    </Popover.Button>
  );

  return (
    <div ref={setContainer} className={cn("flex h-full items-center", className)}>
      <Popover
        open={isOpen}
        modal={false}
        onOpenChange={(open, details) => {
          if ((open && closed) || (details.reason === "escape-key" && isComposing(details.event))) {
            details.cancel();
            return;
          }
          // Leaving for another control must not let the closing calendar take its focus back (Safari too).
          returnFocus.current = open || (details.reason !== "outside-press" && details.reason !== "focus-out");
          show(open);
        }}
      >
        {comboButton}
        {(renderInPortal || container) && (
          <Popover.Panel
            aria-label={label}
            data-prevent-outside-click
            initialFocus={false}
            finalFocus={() => returnFocus.current}
            sideOffset={4}
            placement={placement ?? "bottom-start"}
            positionerClassName="z-30"
            containerRef={renderInPortal ? undefined : { current: container }}
            className="overflow-hidden rounded-md border-[0.5px] border-subtle-1 bg-surface-1 shadow-raised-200"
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
          </Popover.Panel>
        )}
      </Popover>
      {canClear && (
        <button
          type="button"
          aria-label={`${t("common.clear_date")}: ${label}`}
          aria-disabled={busy || undefined}
          className={cn(
            "rounded-sm p-0.5 text-placeholder hover:text-primary",
            busy && "cursor-progress",
            clearIconClassName
          )}
          onClick={(event) => {
            // in a row's link, a press here is the range's alone: it neither opens the row nor follows the link
            event.preventDefault();
            event.stopPropagation();
            if (busy) return;
            onSelect?.({ from: undefined, to: undefined });
            // this button goes once the days do, and would take the keyboard's focus with it
            trigger.current?.focus();
          }}
        >
          <CloseOutline className="h-2.5 w-2.5" />
        </button>
      )}
    </div>
  );
});
