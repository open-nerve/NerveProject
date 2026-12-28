/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { Controller, useForm } from "react-hook-form";
import { Button } from "@nerve/propel/button";
import { Calendar } from "@nerve/propel/calendar";
import { CloseOutline } from "@makeplane/propel/icons";
import { useTranslation } from "@nerve/i18n";
import { EModalPosition, EModalWidth, ModalCore, ModalTitle } from "@nerve/ui";
import { renderFormattedPayloadDate, renderFormattedDate } from "@nerve/utils";
// hooks
import { useUserProfile } from "@/hooks/store/user";
import { startOfToday } from "@/lib/today";
// local
import { DateFilterSelect } from "./date-filter-select";

type Props = {
  title: string;
  handleClose: () => void;
  isOpen: boolean;
  onSelect: (val: string[]) => void;
};

/** The days chosen, null until one is. */
type TFormValues = {
  filterType: "before" | "after" | "range";
  date1: Date | null;
  date2: Date | null;
};

export const DateFilterModal = observer(function DateFilterModal({ title, handleClose, isOpen, onSelect }: Props) {
  const { t, language } = useTranslation();
  const weekStartsOn = useUserProfile().data?.start_of_the_week;
  const { handleSubmit, watch, control } = useForm<TFormValues>({
    defaultValues: { filterType: "range", date1: null, date2: null },
  });
  // today, and the same day a month on, until others are chosen
  const today = startOfToday();
  const date1 = watch("date1") ?? today;
  const date2 = watch("date2") ?? new Date(today.getFullYear(), today.getMonth() + 1, today.getDate());

  const handleFormSubmit = ({ filterType }: TFormValues) => {
    if (filterType === "range")
      onSelect([`${renderFormattedPayloadDate(date1)};after`, `${renderFormattedPayloadDate(date2)};before`]);
    else onSelect([`${renderFormattedPayloadDate(date1)};${filterType}`]);

    handleClose();
  };

  const isInvalid = watch("filterType") === "range" && date1 > date2;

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
            render={({ field: { onChange } }) => (
              <Calendar
                className="rounded-md border border-subtle p-3"
                captionLayout="dropdown"
                selected={date1}
                defaultMonth={date1}
                onSelect={(date: Date | undefined) => {
                  if (!date) return;
                  onChange(date);
                }}
                mode="single"
                weekStartsOn={weekStartsOn}
                disabled={watch("filterType") === "range" ? [{ after: date2 }] : undefined}
              />
            )}
          />
          {watch("filterType") === "range" && (
            <Controller
              control={control}
              name="date2"
              render={({ field: { onChange } }) => (
                <Calendar
                  className="rounded-md border border-subtle p-3"
                  captionLayout="dropdown"
                  selected={date2}
                  defaultMonth={date2}
                  onSelect={(date: Date | undefined) => {
                    if (!date) return;
                    onChange(date);
                  }}
                  mode="single"
                  weekStartsOn={weekStartsOn}
                  disabled={[{ before: date1 }]}
                />
              )}
            />
          )}
        </div>
        {watch("filterType") === "range" && (
          <h6 className="flex items-center gap-1 text-11">
            <span className="text-secondary">{t("date_filter.range_after")}</span>
            <span>{renderFormattedDate(date1, language)}</span>
            <span className="ml-1 text-secondary">{t("date_filter.range_before")}</span>
            {!isInvalid && <span>{renderFormattedDate(date2, language)}</span>}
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
