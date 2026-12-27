/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import { CloseOutline, SearchOutline } from "@makeplane/propel/icons";
// nerve imports
import { DATE_AFTER_FILTER_OPTIONS } from "@nerve/constants";
import { useTranslation } from "@nerve/i18n";
import { toggledOptions } from "@nerve/utils";
// components
import { FilterOption } from "@/components/common/filter-menu";
import { FilterDate } from "@/components/common/filters/date";
import { FilterMembers } from "@/components/common/filters/members";
// hooks
import { useMember } from "@/hooks/store/use-member";
import { useModuleFilters } from "@/hooks/store/use-module-filters";
import { useFavoritesOffered } from "@/hooks/use-favorites-offered";
// store
import type { ModuleListKind } from "@/store/planning/module_filter.store";
// local imports
import { FilterStatus } from "./status";

type Props = {
  /** The workspace of the page's address. */
  workspaceSlug: string;
  projectId: string;
  /** The project's list the filters are of: its modules list, or its archive. */
  list: ModuleListKind;
};

/**
 * The option of a project's modules list that shows the caller's favorites alone (M7/P7 spec 2.6, R17): one of its
 * own, no filter of a section nor one the menu's search finds, turned on or off in the list's filters (the session's);
 * offered once the caller is offered his favorites in the workspace of the page's address (useFavoritesOffered: its
 * admin or member, his list held), and none otherwise.
 */
const FavoritesOption = observer(function FavoritesOption({ workspaceSlug, projectId }: Omit<Props, "list">) {
  // hooks
  const { t } = useTranslation();
  const { getFavoritesOnly, setFavoritesOnly } = useModuleFilters();
  const offered = useFavoritesOffered(workspaceSlug) !== undefined;
  const favoritesOnly = getFavoritesOnly(projectId, "default");

  if (!offered) return null;

  return (
    <div className="py-2">
      <FilterOption
        isChecked={favoritesOnly}
        onClick={() => setFavoritesOnly(projectId, "default", !favoritesOnly)}
        title={t("favorites")}
      />
    </div>
  );
});

/**
 * The filters' menu of a project's modules list or archive (P6a spec 2.4, R14): first, on the list alone, the option
 * of the caller's favorites (FavoritesOption; an archived module is no favorite's); nerve's status (the list's alone,
 * as the old page had it), the lead and the members, who are the members of the workspace of the page's address
 * (getWorkspaceMemberIds, by its slug: never the router's), the day a module starts and the day it is due; a search of
 * its options. Each option picked turns on, or off if on, in the project's filters of the list (the session's). The
 * menu opens on its button, from which Tab goes into it (FiltersDropdown).
 */
export const ModuleFiltersSelection = observer(function ModuleFiltersSelection(props: Props) {
  const { workspaceSlug, projectId, list } = props;
  // states
  const [filtersSearchQuery, setFiltersSearchQuery] = useState("");
  // hooks
  const { t } = useTranslation();
  const { getFilters, updateFilters } = useModuleFilters();
  const {
    workspace: { getWorkspaceMemberIds },
  } = useMember();
  const filters = getFilters(projectId, list);
  const memberIds = getWorkspaceMemberIds(workspaceSlug);

  return (
    <div className="flex h-full w-full flex-col overflow-hidden">
      <div className="bg-surface-1 p-2.5 pb-0">
        <div className="flex items-center gap-1.5 rounded-sm border-[0.5px] border-subtle bg-surface-2 px-1.5 py-1 text-11">
          <SearchOutline className="text-placeholder" width={12} height={12} aria-hidden="true" />
          <input
            type="text"
            className="w-full bg-surface-2 outline-none placeholder:text-placeholder"
            placeholder={t("common.filter_options.search")}
            aria-label={t("common.filter_options.search")}
            value={filtersSearchQuery}
            onChange={(e) => setFiltersSearchQuery(e.target.value)}
          />
          {filtersSearchQuery !== "" && (
            <button
              type="button"
              className="grid place-items-center"
              aria-label={t("common.search.clear")}
              onClick={() => setFiltersSearchQuery("")}
            >
              <CloseOutline className="text-tertiary" height={12} width={12} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
      <div className="vertical-scrollbar scrollbar-sm h-full w-full divide-y divide-subtle-1 overflow-y-auto px-2.5">
        {list === "default" && <FavoritesOption workspaceSlug={workspaceSlug} projectId={projectId} />}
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
          <FilterMembers
            inOrderGiven
            title={t("lead")}
            appliedFilters={filters.lead}
            handleUpdate={(lead) => updateFilters(projectId, list, { lead: toggledOptions(filters.lead, [lead]) })}
            memberIds={memberIds}
            searchQuery={filtersSearchQuery}
          />
        </div>
        <div className="py-2">
          <FilterMembers
            inOrderGiven
            title={t("members")}
            appliedFilters={filters.members}
            handleUpdate={(member) =>
              updateFilters(projectId, list, { members: toggledOptions(filters.members, [member]) })
            }
            memberIds={memberIds}
            searchQuery={filtersSearchQuery}
          />
        </div>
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
            title={t("due_date")}
            appliedFilters={filters.target_date}
            handleUpdate={(days) =>
              updateFilters(projectId, list, { target_date: toggledOptions(filters.target_date, days) })
            }
            searchQuery={filtersSearchQuery}
          />
        </div>
      </div>
    </div>
  );
});
