/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { STATE_GROUPS } from "@nerve/constants";
import { useTranslation } from "@nerve/i18n";
import { StateGroupIcon } from "@nerve/propel/icons";
// components
import { FilterSection } from "@/components/common/filter-menu";

type Props = {
  appliedFilters: string[] | null;
  handleUpdate: (val: string) => void;
  searchQuery: string;
};

export function FilterStateGroup({ appliedFilters, handleUpdate, searchQuery }: Props) {
  const { t } = useTranslation();

  return (
    <FilterSection
      title={t("common.state_group")}
      chosen={appliedFilters?.length ?? 0}
      searchQuery={searchQuery}
      options={Object.values(STATE_GROUPS).map(({ key, i18n_label }) => ({
        key,
        label: t(i18n_label),
        icon: <StateGroupIcon stateGroup={key} />,
        checked: !!appliedFilters?.includes(key),
        pick: () => handleUpdate(key),
      }))}
    />
  );
}
