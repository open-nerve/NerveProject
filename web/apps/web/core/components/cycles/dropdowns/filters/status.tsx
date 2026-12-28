/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { CycleStatus } from "@nerve/api-client";
import { CYCLE_STATUS } from "@nerve/constants";
import { useTranslation } from "@nerve/i18n";
// components
import { FilterSection } from "@/components/common/filter-menu";

type Props = {
  appliedFilters: readonly CycleStatus[] | undefined;
  /** Turns the status on, or off if on. */
  handleUpdate: (status: CycleStatus) => void;
  searchQuery: string;
};

/** The options of the filters' menu for nerve's status of a cycle (P5a spec 2.3), each by its name in the page. */
export function FilterStatus({ appliedFilters, handleUpdate, searchQuery }: Props) {
  const { t } = useTranslation();

  return (
    <FilterSection
      title={t("project_cycles.filters.status")}
      chosen={appliedFilters?.length ?? 0}
      searchQuery={searchQuery}
      options={CYCLE_STATUS.map(({ value, i18n_title }) => ({
        key: value,
        label: t(i18n_title),
        checked: !!appliedFilters?.includes(value),
        pick: () => handleUpdate(value),
      }))}
    />
  );
}
