/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { sortBy } from "lodash-es";
import { observer } from "mobx-react";
import { useTranslation } from "@nerve/i18n";
import { Logo } from "@nerve/propel/emoji-icon-picker";
// components
import { FilterSection } from "@/components/common/filter-menu";
// hooks
import { useProject } from "@/hooks/store/use-project";

type Props = {
  appliedFilters: string[] | null;
  handleUpdate: (val: string) => void;
  searchQuery: string;
};

export const FilterProjects = observer(function FilterProjects(props: Props) {
  const { appliedFilters, handleUpdate, searchQuery } = props;
  const { t } = useTranslation();
  const { getProjectById, joinedProjectIds } = useProject();
  const projects = sortBy(
    joinedProjectIds.map((projectId) => getProjectById(projectId)!),
    [({ id }) => !appliedFilters?.includes(id), ({ name }) => name.toLowerCase()]
  );

  return (
    <FilterSection
      title={t("common.project")}
      chosen={appliedFilters?.length ?? 0}
      searchQuery={searchQuery}
      abridged
      options={projects.map(({ id, name, logo_props }) => ({
        key: id,
        label: name,
        icon: (
          <span className="grid h-4 w-4 flex-shrink-0 place-items-center">
            <Logo logo={logo_props} size={12} />
          </span>
        ),
        checked: !!appliedFilters?.includes(id),
        pick: () => handleUpdate(id),
      }))}
    />
  );
});
