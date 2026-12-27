/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { useParams } from "react-router";
import { ChevronDownOutline, FilterOutline } from "@makeplane/propel/icons";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import { calculateTotalFilters } from "@nerve/utils";
// components
import { FiltersDropdown } from "@/components/issues/issue-layouts/filters";
import { ProjectFiltersSelection } from "@/components/project/dropdowns/filters";
import { ProjectOrderByDropdown } from "@/components/project/dropdowns/order-by";
// hooks
import { useMember } from "@/hooks/store/use-member";
import { useProjectFilter } from "@/hooks/store/use-project-filter";

export const ProjectsListMobileHeader = observer(function ProjectsListMobileHeader() {
  // i18n
  const { t } = useTranslation();
  // router
  const { workspaceSlug } = useParams();
  const {
    currentWorkspaceDisplayFilters: displayFilters,
    currentWorkspaceFilters: filters,
    toggleFilter,
    updateDisplayFilters,
  } = useProjectFilter();

  const {
    workspace: { getWorkspaceMemberIds },
  } = useMember();

  const isFiltersApplied = calculateTotalFilters(filters ?? {}) !== 0;

  return (
    <div className="flex w-full border-b border-subtle bg-surface-1 py-2 md:hidden">
      <ProjectOrderByDropdown
        value={displayFilters?.order_by}
        onChange={(val) => {
          if (!workspaceSlug || val === displayFilters?.order_by) return;
          updateDisplayFilters(workspaceSlug, {
            order_by: val,
          });
        }}
        isMobile
      />
      <div className="flex w-full justify-around border-l border-subtle">
        <FiltersDropdown
          icon={<FilterOutline className="h-3 w-3" />}
          title={t("common.filters")}
          placement="bottom-end"
          menuButton={
            <div className="flex items-center gap-2 text-13 text-secondary">
              <FilterOutline className="h-3 w-3" />
              {t("common.filters")}
              <ChevronDownOutline className="h-3 w-3" />
            </div>
          }
          isFiltersApplied={isFiltersApplied}
        >
          <ProjectFiltersSelection
            displayFilters={displayFilters ?? {}}
            filters={filters ?? {}}
            handleFiltersUpdate={(key, value) => {
              if (!workspaceSlug) return;
              toggleFilter(workspaceSlug, key, value);
            }}
            handleDisplayFiltersUpdate={(val) => {
              if (!workspaceSlug) return;
              updateDisplayFilters(workspaceSlug, val);
            }}
            memberIds={workspaceSlug ? getWorkspaceMemberIds(workspaceSlug) : undefined}
          />
        </FiltersDropdown>
      </div>
    </div>
  );
});
