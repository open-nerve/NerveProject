/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
// nerve imports
import { DATE_AFTER_FILTER_OPTIONS } from "@nerve/constants";
import { useTranslation } from "@nerve/i18n";
import { toggledOptions } from "@nerve/utils";
// components
import { FilterSearch } from "@/components/common/filter-menu";
import { FilterDate } from "@/components/common/filters/date";
// hooks
import { useCycleFilters } from "@/hooks/store/use-cycle-filters";
// store
import type { CycleList } from "@/store/planning/cycle-filter.store";
// local imports
import { FilterStatus } from "./status";

type Props = {
  projectId: string;
  /** The project's list the filters are of: its cycles list, or its archive. */
  list: CycleList;
};

/**
 * The filters' menu of a project's cycles list or archive (P5a spec 2.3): nerve's status (the list's alone: each
 * archived cycle has ended), the day a cycle starts and the day it ends; a search of its options. Each option picked
 * turns on, or off if on, in the project's filters of the list (the session's). The menu opens on its button, from
 * which Tab goes into it (FiltersDropdown).
 */
export const CycleFiltersSelection = observer(function CycleFiltersSelection(props: Props) {
  const { projectId, list } = props;
  // states
  const [filtersSearchQuery, setFiltersSearchQuery] = useState("");
  // hooks
  const { t } = useTranslation();
  const { getFilters, updateFilters } = useCycleFilters();
  const filters = getFilters(projectId, list);

  return (
    <div className="flex h-full w-full flex-col overflow-hidden">
      <FilterSearch
        label={t("common.filter_options.search")}
        query={filtersSearchQuery}
        onSearch={setFiltersSearchQuery}
      />
      <div className="vertical-scrollbar scrollbar-sm h-full w-full divide-y divide-subtle-1 overflow-y-auto px-2.5">
        {list === "default" && (
          <div className="py-2">
            <FilterStatus
              appliedFilters={filters.status}
              handleUpdate={(status) =>
                updateFilters(projectId, list, { status: toggledOptions(filters.status, [status]) })
              }
              searchQuery={filtersSearchQuery}
            />
          </div>
        )}
        <div className="py-2">
          <FilterDate
            presets={DATE_AFTER_FILTER_OPTIONS}
            title={t("start_date")}
            appliedFilters={filters.start_date}
            handleUpdate={(days) =>
              updateFilters(projectId, list, { start_date: toggledOptions(filters.start_date, days) })
            }
            searchQuery={filtersSearchQuery}
          />
        </div>
        <div className="py-2">
          <FilterDate
            presets={DATE_AFTER_FILTER_OPTIONS}
            title={t("end_date")}
            appliedFilters={filters.end_date}
            handleUpdate={(days) =>
              updateFilters(projectId, list, { end_date: toggledOptions(filters.end_date, days) })
            }
            searchQuery={filtersSearchQuery}
          />
        </div>
      </div>
    </div>
  );
});
