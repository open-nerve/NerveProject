/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { ISSUE_PRIORITIES } from "@nerve/constants";
import { useTranslation } from "@nerve/i18n";
import { PriorityIcon } from "@nerve/propel/icons";
// components
import { FilterSection } from "@/components/common/filter-menu";

type Props = {
  appliedFilters: string[] | null;
  handleUpdate: (val: string) => void;
  searchQuery: string;
};

export function FilterPriority({ appliedFilters, handleUpdate, searchQuery }: Props) {
  const { t } = useTranslation();

  return (
    <FilterSection
      title={t("common.priority")}
      chosen={appliedFilters?.length ?? 0}
      searchQuery={searchQuery}
      options={ISSUE_PRIORITIES.map(({ key }) => ({
        key,
        label: t(key),
        icon: <PriorityIcon priority={key} className="h-3.5 w-3.5" />,
        checked: !!appliedFilters?.includes(key),
        pick: () => handleUpdate(key),
      }))}
    />
  );
}
