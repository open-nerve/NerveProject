/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { useTranslation } from "@nerve/i18n";
import { renderFormattedDate } from "@nerve/utils";

/**
 * What a filter by a date is called, in the page's language: one of the presets as the menu names it, or after or
 * before a day of the calendar ("2026-11-30;after"); nothing for a value that is neither.
 */
export function dateFilterName(
  value: string,
  presets: readonly { i18n_name: string; value: string }[],
  { t, language }: ReturnType<typeof useTranslation>
): string {
  const preset = presets.find((option) => option.value === value);
  if (preset) return t(preset.i18n_name);
  const [day, operator] = value.split(";");
  if (operator === "after") return t("date_filter.after_day", { day: renderFormattedDate(day, language) });
  if (operator === "before") return t("date_filter.before_day", { day: renderFormattedDate(day, language) });
  return "";
}
