/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useTranslation } from "@nerve/i18n";
// lib
import { dateFilterName } from "@/lib/date-filter-name";
// local imports
import { AppliedFilter } from "./applied-filter";

type Props = {
  /** The days the list's menu offers by name (constants/filter.ts). */
  presets: readonly { i18n_name: string; value: string }[];
  values: readonly string[];
  handleRemove: (value: string) => void;
  className?: string;
};

/** The days a list is filtered by. */
export function AppliedDateFilters({ presets, values, handleRemove, className }: Props) {
  const translation = useTranslation();

  return values.map((value) => (
    <AppliedFilter
      key={value}
      name={dateFilterName(value, presets, translation)}
      onRemove={() => handleRemove(value)}
      className={className}
    />
  ));
}
