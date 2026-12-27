/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { DATE_AFTER_FILTER_OPTIONS } from "@nerve/constants";
import { useTranslation } from "@nerve/i18n";
// components
import { FilterDate } from "@/components/common/filters/date";

type Props = {
  appliedFilters: string[] | null;
  handleUpdate: (val: string[]) => void;
  searchQuery: string;
};

export function FilterStartDate(props: Props) {
  const { t } = useTranslation();
  return <FilterDate {...props} title={t("start_date")} presets={DATE_AFTER_FILTER_OPTIONS} />;
}
