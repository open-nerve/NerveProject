/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "@nerve/i18n";
import { observer } from "mobx-react";
import { CalendarOutline } from "@makeplane/propel/icons";
import type { Matcher } from "@nerve/propel/calendar";
import { Calendar } from "@nerve/propel/calendar";
import { cn, renderFormattedDate, getDate } from "@nerve/utils";
// hooks
import { useUserProfile } from "@/hooks/store/user";
// local imports
import { DropdownButton } from "./buttons";
import { BUTTON_VARIANTS_WITH_TEXT } from "./constants";
import { DatePopover } from "./date-popover";
import type { TDropdownProps } from "./types";

type Props = TDropdownProps & {
  invalid?: boolean;
  describedBy?: string;
  clearIconClassName?: string;
  defaultOpen?: boolean;
  optionsClassName?: string;
  icon?: ReactNode;
  isClearable?: boolean;
  minDate?: Date;
  maxDate?: Date;
  onChange: (val: Date | null) => void;
  onClose?: () => void;
  value: Date | string | null;
  closeOnSelect?: boolean;
  labelClassName?: string;
};

export const DateDropdown = observer(function DateDropdown(props: Props) {
  const { t, language } = useTranslation();
  const {
    buttonClassName,
    buttonContainerClassName,
    buttonVariant,
    className,
    clearIconClassName,
    defaultOpen = false,
    describedBy,
    invalid,
    optionsClassName,
    closeOnSelect = true,
    disabled = false,
    hideIcon = false,
    icon = <CalendarOutline className="h-3 w-3 flex-shrink-0" />,
    isClearable = true,
    minDate,
    maxDate,
    onChange,
    onClose,
    placeholder = t("common.date"),
    placement,
    showTooltip = false,
    tabIndex,
    value,
    labelClassName = "",
  } = props;
  // This is the Popover's sole controlled state. It also serves selection and public defaultOpen.
  const [isOpen, setIsOpen] = useState(defaultOpen && !disabled);
  const { data } = useUserProfile();
  const startOfWeek = data?.start_of_the_week;
  useEffect(() => {
    if (disabled) setIsOpen(false);
  }, [disabled]);
  const isDateSelected = value && value.toString().trim() !== "";
  const day = value ? renderFormattedDate(value, language) : undefined;
  const dropdownOnChange = (date: Date | null) => {
    onChange(date);
    if (closeOnSelect) setIsOpen(false);
  };

  const disabledDays: Matcher[] = [];
  if (minDate) disabledDays.push({ before: minDate });
  if (maxDate) disabledDays.push({ after: maxDate });

  return (
    <DatePopover
      label={placeholder}
      days={day}
      isOpen={isOpen}
      setIsOpen={setIsOpen}
      onClosed={onClose}
      onClear={isClearable && isDateSelected ? () => onChange(null) : undefined}
      clearIconClassName={clearIconClassName}
      className={className}
      buttonContainerClassName={buttonContainerClassName}
      panelClassName={cn("border-strong", optionsClassName)}
      placement={placement}
      tabIndex={tabIndex}
      disabled={disabled}
      invalid={invalid}
      describedBy={describedBy}
      button={
        <DropdownButton
          className={buttonClassName}
          isActive={isOpen}
          tooltipHeading={placeholder}
          tooltipContent={day ?? t("common.none")}
          showTooltip={showTooltip}
          variant={buttonVariant}
        >
          {!hideIcon && icon}
          {BUTTON_VARIANTS_WITH_TEXT.includes(buttonVariant) && (
            <span className={cn("flex-grow truncate text-left text-body-xs-medium", labelClassName)}>
              {day ?? placeholder}
            </span>
          )}
        </DropdownButton>
      }
    >
      <Calendar
        className="rounded-md border border-subtle p-3"
        captionLayout="dropdown"
        selected={getDate(value)}
        defaultMonth={getDate(value)}
        onSelect={(date) => dropdownOnChange(date ?? null)}
        showOutsideDays
        initialFocus
        disabled={disabledDays}
        mode="single"
        fixedWeeks
        weekStartsOn={startOfWeek}
      />
    </DatePopover>
  );
});
