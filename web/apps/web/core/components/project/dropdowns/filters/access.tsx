/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { NETWORK_CHOICES, PROJECT_FILTER_I18N_LABEL } from "@nerve/constants";
import { useTranslation } from "@nerve/i18n";
// components
import { FilterSection } from "@/components/common/filter-menu";
// local imports
import { ProjectNetworkIcon } from "../../project-network-icon";

type Props = {
  appliedFilters: string[] | null;
  handleUpdate: (val: string) => void;
  searchQuery: string;
};

export function FilterAccess({ appliedFilters, handleUpdate, searchQuery }: Props) {
  const { t } = useTranslation();

  return (
    <FilterSection
      title={t(PROJECT_FILTER_I18N_LABEL.access)}
      chosen={appliedFilters?.length ?? 0}
      searchQuery={searchQuery}
      options={NETWORK_CHOICES.map(({ key, iconKey, i18n_label }) => ({
        key: String(key),
        label: t(i18n_label),
        icon: <ProjectNetworkIcon iconKey={iconKey} />,
        checked: !!appliedFilters?.includes(String(key)),
        pick: () => handleUpdate(String(key)),
      }))}
    />
  );
}
