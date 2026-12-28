/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { sortBy } from "lodash-es";
import { observer } from "mobx-react";
import type { State } from "@nerve/api-client";
import { EIconSize } from "@nerve/constants";
import { useTranslation } from "@nerve/i18n";
import { StateGroupIcon } from "@nerve/propel/icons";
// components
import { FilterSection } from "@/components/common/filter-menu";
// hooks
import { useProjectState } from "@/hooks/store/use-project-state";

type Props = {
  appliedFilters: string[] | null;
  handleUpdate: (val: string) => void;
  searchQuery: string;
  states: State[] | undefined;
};

export const FilterState = observer(function FilterState(props: Props) {
  const { appliedFilters, handleUpdate, searchQuery, states } = props;
  const { t } = useTranslation();
  const { getStatePercentageInGroup } = useProjectState();

  return (
    <FilterSection
      title={t("common.state")}
      chosen={appliedFilters?.length ?? 0}
      searchQuery={searchQuery}
      abridged
      options={sortBy(states ?? [], [({ id }) => !appliedFilters?.includes(id)]).map((state) => ({
        key: state.id,
        label: state.name,
        icon: (
          <StateGroupIcon
            stateGroup={state.group}
            color={state.color}
            size={EIconSize.MD}
            percentage={getStatePercentageInGroup(state.id)}
          />
        ),
        checked: !!appliedFilters?.includes(state.id),
        pick: () => handleUpdate(state.id),
      }))}
    />
  );
});
