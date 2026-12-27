/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useTranslation } from "@nerve/i18n";
import { PillButton } from "@makeplane/propel/components/pill";
import { CloseOutline } from "@makeplane/propel/icons";
// nerve imports
import { PROJECT_CREATED_AT_FILTER_OPTIONS, PROJECT_FILTER_I18N_LABEL } from "@nerve/constants";
import { Tooltip } from "@makeplane/propel/components/tooltip";
import type { TProjectAppliedDisplayFilterKeys, TProjectFilters } from "@nerve/types";
import { EHeaderVariant, Header } from "@nerve/ui";
// components
import { AppliedDateFilters } from "@/components/common/applied-filters/date";
import { AppliedMembersFilters } from "@/components/common/applied-filters/members";
// local imports
import { AppliedAccessFilters } from "./access";
import { AppliedProjectDisplayFilters } from "./project-display-filters";

type Props = {
  appliedFilters: TProjectFilters;
  appliedDisplayFilters: TProjectAppliedDisplayFilterKeys[];
  handleClearAllFilters: () => void;
  handleRemoveFilter: (key: keyof TProjectFilters, value: string | null) => void;
  handleRemoveDisplayFilter: (key: TProjectAppliedDisplayFilterKeys) => void;
  filteredProjects: number;
  totalProjects: number;
};

const MEMBERS_FILTERS = new Set(["lead", "members"]);
const DATE_FILTERS = new Set(["created_at"]);

export function ProjectAppliedFiltersList(props: Props) {
  const { t } = useTranslation();
  const {
    appliedFilters,
    appliedDisplayFilters,
    handleClearAllFilters,
    handleRemoveFilter,
    handleRemoveDisplayFilter,
    filteredProjects,
    totalProjects,
  } = props;

  if (!appliedFilters && !appliedDisplayFilters) return null;
  if (Object.keys(appliedFilters).length === 0 && appliedDisplayFilters.length === 0) return null;

  return (
    <Header variant={EHeaderVariant.TERNARY}>
      <Header.LeftItem>
        {/* Applied filters */}
        {Object.entries(appliedFilters ?? {}).map(([key, value]) => {
          const filterKey = key as keyof TProjectFilters;

          if (!value) return;
          if (Array.isArray(value) && value.length === 0) return;
          const label = t(PROJECT_FILTER_I18N_LABEL[filterKey]);

          return (
            <div
              key={filterKey}
              className="my-auto flex min-h-9 cursor-pointer flex-wrap items-center gap-1.5 rounded-md border border-subtle p-1.5 text-11 text-tertiary capitalize hover:text-secondary"
            >
              <span className="text-11 text-tertiary">{label}</span>
              {filterKey === "access" && (
                <AppliedAccessFilters handleRemove={(val) => handleRemoveFilter("access", val)} values={value} />
              )}
              {DATE_FILTERS.has(filterKey) && (
                <AppliedDateFilters
                  presets={PROJECT_CREATED_AT_FILTER_OPTIONS}
                  handleRemove={(val) => handleRemoveFilter(filterKey, val)}
                  values={value}
                />
              )}
              {MEMBERS_FILTERS.has(filterKey) && (
                <AppliedMembersFilters handleRemove={(val) => handleRemoveFilter(filterKey, val)} values={value} />
              )}
              <button
                type="button"
                className="grid place-items-center text-tertiary hover:text-secondary"
                onClick={() => handleRemoveFilter(filterKey, null)}
                aria-label={t("common.remove_item", { name: label })}
              >
                <CloseOutline height={12} width={12} />
              </button>
            </div>
          );
        })}
        {/* Applied display filters */}
        {appliedDisplayFilters.length > 0 && (
          <div
            key="project_display_filters"
            className="my-auto flex min-h-9 cursor-pointer flex-wrap items-center gap-1.5 rounded-md border border-subtle p-1.5 text-11 text-tertiary capitalize hover:text-secondary"
          >
            <span className="text-11 text-tertiary">{t("common.projects")}</span>
            <AppliedProjectDisplayFilters
              values={appliedDisplayFilters}
              handleRemove={(key) => handleRemoveDisplayFilter(key)}
            />
          </div>
        )}
        <PillButton
          type="button"
          size="md"
          variant="outline"
          label={t("common.clear_all")}
          endIcon={<CloseOutline height={12} width={12} />}
          onClick={handleClearAllFilters}
        />
      </Header.LeftItem>
      <Header.RightItem>
        <Tooltip
          label={t("workspace_projects.applied_filters_count", { filtered: filteredProjects, total: totalProjects })}
          layout="stacked"
        >
          <span className="rounded-full bg-layer-1 px-2.5 py-1 text-13 font-medium">
            {filteredProjects}/{totalProjects}
          </span>
        </Tooltip>
      </Header.RightItem>
    </Header>
  );
}
