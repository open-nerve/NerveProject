/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import { Controller, useForm } from "react-hook-form";
import { Button } from "@nerve/propel/button";
import { Calendar } from "@nerve/propel/calendar";
import { CloseOutline } from "@makeplane/propel/icons";
import { useTranslation } from "@nerve/i18n";
import { EModalPosition, EModalWidth, ModalCore, ModalTitle } from "@nerve/ui";
import { renderFormattedPayloadDate, renderFormattedDate, getDate } from "@nerve/utils";
// hooks
import { useUserProfile } from "@/hooks/store/user";
// local
import { DateFilterSelect } from "./date-filter-select";

type Props = {
  title: string;
  handleClose: () => void;
  isOpen: boolean;
  onSelect: (val: string[]) => void;
};

type TFormValues = {
  filterType: "before" | "after" | "range";
  date1: Date;
  date2: Date;
};

export const DateFilterModal = observer(function DateFilterModal({ title, handleClose, isOpen, onSelect }: Props) {
  const { t, language } = useTranslation();
  const weekStartsOn = useUserProfile().data?.start_of_the_week;
  const [defaultValues] = useState<TFormValues>(() => {
    const today = new Date();
    return {
      filterType: "range",
      date1: today,
      date2: new Date(today.getFullYear(), today.getMonth() + 1, today.getDate()),
    };
  });
  const { handleSubmit, watch, control } = useForm<TFormValues>({
    defaultValues,
  });

  const handleFormSubmit = (formData: TFormValues) => {
    const { filterType, date1, date2 } = formData;

    if (filterType === "range")
      onSelect([`${renderFormattedPayloadDate(date1)};after`, `${renderFormattedPayloadDate(date2)};before`]);
    else onSelect([`${renderFormattedPayloadDate(date1)};${filterType}`]);

    handleClose();
  };

  const date1 = getDate(watch("date1"));
  const date2 = getDate(watch("date2"));

  const isInvalid = watch("filterType") === "range" && date1 && date2 ? date1 > date2 : false;

  return (
    <ModalCore isOpen={isOpen} handleClose={handleClose} position={EModalPosition.CENTER} width={EModalWidth.XXL}>
      {/* its name, the date it filters, for assistive technology alone: the select at its top shows it */}
      <ModalTitle className="sr-only">{title}</ModalTitle>
      <form className="space-y-4 px-5 py-8 sm:p-6">
        <div className="flex w-full justify-between">
          <Controller
            control={control}
            name="filterType"
            render={({ field: { value, onChange } }) => (
              <DateFilterSelect title={title} value={value} onChange={onChange} />
            )}
          />
          <button type="button" aria-label={t("close")} onClick={handleClose}>
            <CloseOutline className="h-4 w-4" />
          </button>
        </div>
        <div className="flex w-full justify-between gap-4">
          <Controller
            control={control}
            name="date1"
            render={({ field: { value, onChange } }) => {
              const dateValue = getDate(value);
              const date2Value = getDate(watch("date2"));
              return (
                <Calendar
                  className="rounded-md border border-subtle p-3"
                  captionLayout="dropdown"
                  selected={dateValue}
                  defaultMonth={dateValue}
                  onSelect={(date: Date | undefined) => {
                    if (!date) return;
                    onChange(date);
                  }}
                  mode="single"
                  weekStartsOn={weekStartsOn}
                  disabled={watch("filterType") === "range" && date2Value ? [{ after: date2Value }] : undefined}
                />
              );
            }}
          />
          {watch("filterType") === "range" && (
            <Controller
              control={control}
              name="date2"
              render={({ field: { value, onChange } }) => {
                const dateValue = getDate(value);
                const date1Value = getDate(watch("date1"));
                return (
                  <Calendar
                    className="rounded-md border border-subtle p-3"
                    captionLayout="dropdown"
                    selected={dateValue}
                    defaultMonth={dateValue}
                    onSelect={(date: Date | undefined) => {
                      if (!date) return;
                      onChange(date);
                    }}
                    mode="single"
                    weekStartsOn={weekStartsOn}
                    disabled={date1Value ? [{ before: date1Value }] : undefined}
                  />
                );
              }}
            />
          )}
        </div>
        {watch("filterType") === "range" && (
          <h6 className="flex items-center gap-1 text-11">
            <span className="text-secondary">{t("date_filter.range_after")}</span>
            <span>{renderFormattedDate(watch("date1"), language)}</span>
            <span className="ml-1 text-secondary">{t("date_filter.range_before")}</span>
            {!isInvalid && <span>{renderFormattedDate(watch("date2"), language)}</span>}
          </h6>
        )}
        <div className="flex justify-end gap-4">
          <Button variant="secondary" size="lg" onClick={handleClose}>
            {t("cancel")}
          </Button>
          <Button
            variant="primary"
            size="lg"
            type="button"
            onClick={handleSubmit(handleFormSubmit)}
            disabled={isInvalid}
          >
            {t("date_filter.apply")}
          </Button>
        </div>
      </form>
    </ModalCore>
  );
});
