/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import React, { useEffect, useId, useState } from "react";
import { observer } from "mobx-react";
import { Field, FieldError } from "@makeplane/propel/components/field";
import { useTranslation } from "@nerve/i18n";
import type { DateRange } from "@nerve/propel/calendar";
// nerve imports
import type { TDateRangeFilterFieldConfig, TFilterConditionNode, TFilterProperty } from "@nerve/types";
import { cn, getDate, renderFormattedPayloadDate, toFilterArray } from "@nerve/utils";
// components
import { DateRangeDropdown } from "@/components/dropdowns/date-range";
// local imports
import { COMMON_FILTER_ITEM_BORDER_CLASSNAME } from "../../shared";

type TDateRangeFilterValueInputProps<P extends TFilterProperty> = {
  config: TDateRangeFilterFieldConfig;
  condition: TFilterConditionNode<P, string>;
  isDisabled?: boolean;
  onChange: (value: string[]) => void;
};

export const DateRangeFilterValueInput = observer(function DateRangeFilterValueInput<P extends TFilterProperty>(
  props: TDateRangeFilterValueInputProps<P>
) {
  const { config, condition, isDisabled, onChange } = props;
  const { t } = useTranslation();
  const errorId = useId();
  // the range as picked, while the condition is the one it was picked for: a day alone stays here, saying what it lacks
  const [draft, setDraft] = useState<{ source: string; range: DateRange }>();
  const [fromRaw, toRaw] = toFilterArray<string>(condition.value);
  const source = JSON.stringify([condition.id, condition.property, condition.operator, fromRaw, toRaw]);
  useEffect(() => setDraft(undefined), [source]);
  const picked = draft?.source === source ? draft.range : undefined;
  const { from, to } = picked ?? { from: getDate(fromRaw), to: getDate(toRaw) };
  const outsideBounds = (date: Date | undefined) =>
    !!date && ((!!config.min && date < config.min) || (!!config.max && date > config.max));
  const error =
    outsideBounds(from) || outsideBounds(to)
      ? t("common.filter_dates.out_of_bounds")
      : picked && !from !== !to
        ? t("common.filter_dates.incomplete")
        : undefined;

  const handleSelect = (range: DateRange) => {
    if (isDisabled) return;
    setDraft({ source, range });
    const start = renderFormattedPayloadDate(range.from);
    const end = renderFormattedPayloadDate(range.to);
    if (!start && !end) onChange([]);
    else if (start && end && !outsideBounds(range.from) && !outsideBounds(range.to)) onChange([start, end]);
  };

  return (
    <Field invalid={!!error}>
      <DateRangeDropdown
        value={{ from, to }}
        onSelect={handleSelect}
        minDate={config.min}
        maxDate={config.max}
        invalid={!!error}
        describedBy={error ? errorId : undefined}
        isClearable
        mergeDates
        placeholder={{ from: t("common.filter_dates.choose") }}
        buttonVariant="transparent-with-text"
        buttonClassName={cn("rounded-none", {
          [COMMON_FILTER_ITEM_BORDER_CLASSNAME]: !isDisabled,
          "text-danger-primary": !!error,
          "hover:bg-surface-1": isDisabled,
        })}
        renderPlaceholder
        renderInPortal
        defaultOpen={!fromRaw && !toRaw}
        disabled={isDisabled}
      />
      {error && (
        <FieldError match size="lg" id={errorId}>
          {error}
        </FieldError>
      )}
    </Field>
  );
});
