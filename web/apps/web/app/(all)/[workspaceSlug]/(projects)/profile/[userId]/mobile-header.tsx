/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { useParams } from "react-router";
import { ChevronDownOutline } from "@makeplane/propel/icons";
import { ISSUE_LAYOUTS } from "@nerve/constants";
import { useTranslation } from "@nerve/i18n";
import { EIssuesStoreType } from "@nerve/types";
import { CustomMenu } from "@nerve/ui";
// components
import { FiltersDropdown } from "@/components/common/filter-menu";
import { DisplayFiltersSelection } from "@/components/issues/issue-layouts/filters";
import { IssueLayoutIcon } from "@/components/issues/issue-layouts/layout-icon";
import { usePageDisplay } from "@/components/issues/use-page-display";
// lib
import { layoutsOf } from "@/lib/issue-list/page-layouts";

const LAYOUTS = layoutsOf(EIssuesStoreType.PROFILE);

export const ProfileIssuesMobileHeader = observer(function ProfileIssuesMobileHeader() {
  // nerve i18n
  const { t } = useTranslation();
  // router
  const { userId } = useParams();
  // the page's preferences
  const { changeLayout, display } = usePageDisplay(EIssuesStoreType.PROFILE, userId ?? "");

  return (
    <div className="flex justify-evenly border-b border-subtle py-2 md:hidden">
      <CustomMenu
        maxHeight="md"
        className="flex flex-grow justify-center text-13 text-secondary"
        placement="bottom-start"
        customButton={
          <div className="flex-center flex text-13 text-secondary">
            {t("common.layout")}
            <ChevronDownOutline className="my-auto ml-2 h-4 w-4 text-secondary" />
          </div>
        }
        customButtonClassName="flex flex-center text-secondary text-13"
        closeOnSelect
      >
        {ISSUE_LAYOUTS.filter(({ key }) => LAYOUTS.includes(key)).map(({ key, i18n_title }) => (
          <CustomMenu.MenuItem key={key} onClick={() => changeLayout(key)} className="flex items-center gap-2">
            <IssueLayoutIcon layout={key} className="h-3 w-3" />
            <div className="text-tertiary">{t(i18n_title)}</div>
          </CustomMenu.MenuItem>
        ))}
      </CustomMenu>
      <div className="flex flex-grow items-center justify-center border-l border-subtle text-13 text-secondary">
        <FiltersDropdown
          title={t("common.display")}
          placement="bottom-end"
          menuButton={
            <div className="flex-center flex text-13 text-secondary">
              {t("common.display")}
              <ChevronDownOutline className="ml-2 h-4 w-4 text-secondary" />
            </div>
          }
        >
          <DisplayFiltersSelection {...display} />
        </FiltersDropdown>
      </div>
    </div>
  );
});
