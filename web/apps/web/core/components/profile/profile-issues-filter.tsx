/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { useParams } from "react-router";
import { PreferencesOutline } from "@makeplane/propel/icons";
import { useTranslation } from "@nerve/i18n";
import { EIssuesStoreType } from "@nerve/types";
// components
import { FiltersDropdown } from "@/components/common/filter-menu";
import { DisplayFiltersSelection, LayoutSelection } from "@/components/issues/issue-layouts/filters";
import { usePageDisplay } from "@/components/issues/use-page-display";
import { WorkItemFiltersToggle } from "@/components/work-item-filters/filters-toggle";
// lib
import { layoutsOf } from "@/lib/issue-list/page-layouts";

const LAYOUTS = layoutsOf(EIssuesStoreType.PROFILE);

export const ProfileIssuesFilter = observer(function ProfileIssuesFilter() {
  // i18n
  const { t } = useTranslation();
  // router
  const { userId } = useParams();
  // the page's preferences
  const { layout, changeLayout, display } = usePageDisplay(EIssuesStoreType.PROFILE, userId ?? "");

  return (
    <div className="relative flex items-center justify-end gap-2">
      <LayoutSelection layouts={LAYOUTS} onChange={changeLayout} selectedLayout={layout} />
      {userId && <WorkItemFiltersToggle entityType={EIssuesStoreType.PROFILE} entityId={userId} />}
      <FiltersDropdown
        miniIcon={<PreferencesOutline className="size-3.5" />}
        title={t("common.display")}
        placement="bottom-end"
      >
        <DisplayFiltersSelection {...display} />
      </FiltersDropdown>
    </div>
  );
});
