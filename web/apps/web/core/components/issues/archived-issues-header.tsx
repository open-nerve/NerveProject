/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { useParams } from "react-router";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import { EIssuesStoreType } from "@nerve/types";
import { EHeaderVariant, Header } from "@nerve/ui";
// components
import { ArchiveTabsList } from "@/components/archives/archive-tabs-list";
import { FiltersDropdown } from "@/components/common/filter-menu";
import { DisplayFiltersSelection } from "@/components/issues/issue-layouts/filters";
import { WorkItemFiltersToggle } from "@/components/work-item-filters/filters-toggle";
// hooks
import { mayReadList } from "@/hooks/list-pages";
import { useUserPermissions } from "@/hooks/store/user";
// local imports
import { usePageDisplay } from "./use-page-display";

export const ArchivedIssuesHeader = observer(function ArchivedIssuesHeader() {
  // router
  const { workspaceSlug, projectId } = useParams();
  // the page's preferences
  const { display } = usePageDisplay(EIssuesStoreType.ARCHIVED, projectId ?? "");
  const allowed = mayReadList(EIssuesStoreType.ARCHIVED, useUserPermissions(), { workspaceSlug, projectId });
  // i18n
  const { t } = useTranslation();

  if (!projectId || !allowed) return null;
  return (
    <Header variant={EHeaderVariant.SECONDARY}>
      <Header.LeftItem>
        <ArchiveTabsList />
      </Header.LeftItem>
      <Header.RightItem className="items-center">
        <WorkItemFiltersToggle entityType={EIssuesStoreType.ARCHIVED} entityId={projectId} />
        <FiltersDropdown title={t("common.display")} placement="bottom-end">
          <DisplayFiltersSelection {...display} />
        </FiltersDropdown>
      </Header.RightItem>
    </Header>
  );
});
