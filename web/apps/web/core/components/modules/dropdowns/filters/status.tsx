/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { ModuleStatus } from "@nerve/api-client";
import { MODULE_STATUS } from "@nerve/constants";
import { useTranslation } from "@nerve/i18n";
import { ModuleStatusIcon } from "@nerve/propel/icons";
// components
import { FilterSection } from "@/components/common/filter-menu";

type Props = {
  appliedFilters: readonly ModuleStatus[] | undefined;
  /** Turns the status on, or off if on. */
  handleUpdate: (status: ModuleStatus) => void;
  searchQuery: string;
};

/** The options of the filters' menu for nerve's status of a module (P6a spec 2.4), each by its name in the page. */
export function FilterStatus({ appliedFilters, handleUpdate, searchQuery }: Props) {
  const { t } = useTranslation();

  return (
    <FilterSection
      title={t("project_module.status")}
      chosen={appliedFilters?.length ?? 0}
      searchQuery={searchQuery}
      options={MODULE_STATUS.map(({ value, i18n_label }) => ({
        key: value,
        label: t(i18n_label),
        icon: <ModuleStatusIcon status={value} />,
        checked: !!appliedFilters?.includes(value),
        pick: () => handleUpdate(value),
      }))}
    />
  );
}
