/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import { useParams } from "react-router";
// nerve imports
import { DATE_BEFORE_FILTER_OPTIONS } from "@nerve/constants";
import { useTranslation } from "@nerve/i18n";
// components
import { FilterOption, FilterSearch } from "@/components/common/filter-menu";
import { FilterDate } from "@/components/common/filters/date";
import { FilterMembers } from "@/components/common/filters/members";
// hooks
import { useFavoritesOffered } from "@/hooks/use-favorites-offered";
import { usePlatformOS } from "@/hooks/use-platform-os";
// local imports
import type { ViewListFilters, ViewListValuesKey } from "../view-list-order";

type Props = {
  /** The filters applied to the list. */
  filters: ViewListFilters;
  /** Applies these filters instead. */
  onChange: (filters: ViewListFilters) => void;
  /** Those whose views the list may be filtered by: the project's members. */
  memberIds: string[] | undefined;
};

/**
 * The option of a project's views list that shows the caller's favorites alone (M7/P7 spec 2.6, R17): one of its own,
 * no filter of a section nor one the panel's search finds, turned on or off in the list's filters (the page's);
 * offered once the caller is offered his favorites in the workspace of the page's address (useFavoritesOffered: its
 * admin or member, his list held), and none otherwise.
 */
const FavoritesOption = observer(function FavoritesOption({ filters, onChange }: Omit<Props, "memberIds">) {
  // router
  const { workspaceSlug } = useParams();
  // nerve hooks
  const { t } = useTranslation();
  // store hooks
  const offered = useFavoritesOffered(workspaceSlug) !== undefined;

  if (!offered) return null;

  return (
    <div className="py-2">
      <FilterOption
        isChecked={filters.favorites}
        onClick={() => onChange({ ...filters, favorites: !filters.favorites })}
        title={t("favorites")}
      />
    </div>
  );
});

/**
 * The panel of a project's views list's filters (P6a spec 2.3): first, the option of the caller's favorites
 * (FavoritesOption); the dates of their creation and their owners, which a search narrows; each option chosen is
 * applied, chosen again, it is not.
 */
export const ViewFiltersSelection = observer(function ViewFiltersSelection(props: Props) {
  const { filters, onChange, memberIds } = props;
  // nerve hooks
  const { t } = useTranslation();
  // states
  const [filtersSearchQuery, setFiltersSearchQuery] = useState("");
  // store
  const { isMobile } = usePlatformOS();

  /** Applies the filter of key with value, or each of values, if it did not, and without it if it did. */
  const toggle = (key: ViewListValuesKey, value: string | string[]) => {
    const values = Array.isArray(value) ? value : [value];
    const kept = filters[key].filter((each) => !values.includes(each));
    const added = values.filter((each) => !filters[key].includes(each));
    onChange({ ...filters, [key]: [...kept, ...added] });
  };

  return (
    <div className="flex h-full w-full flex-col overflow-hidden">
      <FilterSearch
        label={t("common.search.label")}
        query={filtersSearchQuery}
        onSearch={setFiltersSearchQuery}
        focusOnOpen={!isMobile}
      />
      <div className="vertical-scrollbar scrollbar-sm h-full w-full divide-y divide-subtle-1 overflow-y-auto px-2.5">
        <FavoritesOption filters={filters} onChange={onChange} />
        {/* created date */}
        <div className="py-2">
          <FilterDate
            title={t("intake_issue.filters.created_at")}
            presets={DATE_BEFORE_FILTER_OPTIONS}
            appliedFilters={filters.created_at}
            handleUpdate={(value) => toggle("created_at", value)}
            searchQuery={filtersSearchQuery}
          />
        </div>

        {/* created by */}
        <div className="py-2">
          <FilterMembers
            title={t("common.created_by")}
            appliedFilters={filters.owned_by}
            handleUpdate={(value) => toggle("owned_by", value)}
            searchQuery={filtersSearchQuery}
            memberIds={memberIds}
          />
        </div>
      </div>
    </div>
  );
});
