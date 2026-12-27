/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { PROJECT_DISPLAY_FILTER_OPTIONS } from "@nerve/constants";
import { useTranslation } from "@nerve/i18n";
import type { TProjectAppliedDisplayFilterKeys } from "@nerve/types";
// components
import { AppliedFilter } from "@/components/common/applied-filters/applied-filter";

type Props = {
  handleRemove: (key: TProjectAppliedDisplayFilterKeys) => void;
  values: TProjectAppliedDisplayFilterKeys[];
};

export function AppliedProjectDisplayFilters({ handleRemove, values }: Props) {
  const { t } = useTranslation();

  return values.map((key) => {
    const label = PROJECT_DISPLAY_FILTER_OPTIONS.find((option) => option.key === key)?.i18n_label;
    return (
      <AppliedFilter
        key={key}
        name={label ? t(label) : ""}
        nameClassName="capitalize"
        onRemove={() => handleRemove(key)}
      />
    );
  });
}
