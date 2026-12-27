/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { useParams } from "react-router";
// nerve imports
import { EIssueFilterType, ISSUE_DISPLAY_FILTERS_BY_PAGE, EUserPermissions } from "@nerve/constants";
import { useTranslation } from "@nerve/i18n";
import type { IIssueDisplayFilterOptions, IIssueDisplayProperties } from "@nerve/types";
import { EIssuesStoreType } from "@nerve/types";
import { EHeaderVariant, Header } from "@nerve/ui";
// components
import { ArchiveTabsList } from "@/components/archives/archive-tabs-list";
import { FiltersDropdown } from "@/components/common/filter-menu";
import { DisplayFiltersSelection } from "@/components/issues/issue-layouts/filters";
import { WorkItemFiltersToggle } from "@/components/work-item-filters/filters-toggle";
// hooks
import { useIssues } from "@/hooks/store/use-issues";
import { useUserPermissions } from "@/hooks/store/user";
import { useLocalIssueFilterUpdate } from "@/hooks/use-local-issue-filter-update";

export const ArchivedIssuesHeader = observer(function ArchivedIssuesHeader() {
  // router
  const { workspaceSlug, projectId } = useParams();
  // store hooks
  const {
    issuesFilter: { getIssueFilters, updateFilters },
  } = useIssues(EIssuesStoreType.ARCHIVED);
  const issueFilters = projectId ? getIssueFilters(projectId, workspaceSlug) : undefined;
  const update = useLocalIssueFilterUpdate(workspaceSlug ?? "", projectId, projectId ?? "");
  const permission = useUserPermissions();
  const role =
    workspaceSlug && projectId
      ? permission.getProjectRoleByWorkspaceSlugAndProjectId(workspaceSlug, projectId)
      : undefined;
  // i18n
  const { t } = useTranslation();
  // for archived issues list layout is the only option
  const activeLayout = "list";

  const handleDisplayFiltersUpdate = (updatedDisplayFilter: Partial<IIssueDisplayFilterOptions>) => {
    if (!workspaceSlug || !projectId) return;

    void update(() => updateFilters(workspaceSlug, projectId, EIssueFilterType.DISPLAY_FILTERS, updatedDisplayFilter));
  };

  const handleDisplayPropertiesUpdate = (property: Partial<IIssueDisplayProperties>) => {
    if (!workspaceSlug || !projectId) return;

    void update(() => updateFilters(workspaceSlug, projectId, EIssueFilterType.DISPLAY_PROPERTIES, property));
  };

  if (!workspaceSlug || !projectId || (role !== EUserPermissions.ADMIN && role !== EUserPermissions.MEMBER))
    return null;
  return (
    <Header variant={EHeaderVariant.SECONDARY}>
      <Header.LeftItem>
        <ArchiveTabsList />
      </Header.LeftItem>
      <Header.RightItem className="items-center">
        <WorkItemFiltersToggle entityType={EIssuesStoreType.ARCHIVED} entityId={projectId} />
        <FiltersDropdown title={t("common.display")} placement="bottom-end">
          <DisplayFiltersSelection
            displayFilters={issueFilters?.displayFilters || {}}
            displayProperties={issueFilters?.displayProperties || {}}
            handleDisplayFiltersUpdate={handleDisplayFiltersUpdate}
            handleDisplayPropertiesUpdate={handleDisplayPropertiesUpdate}
            layoutDisplayFiltersOptions={
              activeLayout ? ISSUE_DISPLAY_FILTERS_BY_PAGE.archived_issues.layoutOptions[activeLayout] : undefined
            }
          />
        </FiltersDropdown>
      </Header.RightItem>
    </Header>
  );
});
