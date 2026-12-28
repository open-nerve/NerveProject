/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// icons
import { FilterOutline } from "@makeplane/propel/icons";
// components
import { PlanningListSearch } from "@/components/planning/list-search";
// hooks
import { useMember } from "@/hooks/store/use-member";
// local imports
import { FiltersDropdown } from "@/components/common/filter-menu";
import { ViewFiltersSelection } from "./filters/filter-selection";
import { ViewOrderByDropdown } from "./filters/order-by";
import { useViewsPageState } from "./page-state";
import { viewFiltersApplied } from "./view-list-order";

type Props = {
  projectId: string;
};

/**
 * The view of a project's views list in its header (P6a spec 2.3): the search of their names, the one the cycles and
 * the modules lists have too (PlanningListSearch), their order, and their filters, whose owners are the project's
 * members, its guests too (getProjectMemberIds); the page's own (useViewsPageState).
 */
export const ViewListHeader = observer(function ViewListHeader(props: Props) {
  const { projectId } = props;
  // store hooks
  const { choices, setChoices } = useViewsPageState();
  const {
    project: { getProjectMemberIds },
  } = useMember();

  return (
    <div className="flex h-full items-center gap-2">
      <PlanningListSearch
        query={choices.search}
        onSearch={(search) => setChoices((current) => ({ ...current, search }))}
      />
      <div className="hidden items-center gap-2 md:flex">
        <ViewOrderByDropdown
          sortBy={choices.sortBy}
          sortKey={choices.sortKey}
          onChange={({ key, order }) =>
            setChoices((current) => ({ ...current, sortKey: key ?? current.sortKey, sortBy: order ?? current.sortBy }))
          }
        />
        <FiltersDropdown
          icon={<FilterOutline className="h-3 w-3" />}
          placement="bottom-end"
          isFiltersApplied={viewFiltersApplied(choices.filters)}
        >
          <ViewFiltersSelection
            filters={choices.filters}
            onChange={(filters) => setChoices((current) => ({ ...current, filters }))}
            memberIds={getProjectMemberIds(projectId, true) ?? undefined}
          />
        </FiltersDropdown>
      </div>
    </div>
  );
});
