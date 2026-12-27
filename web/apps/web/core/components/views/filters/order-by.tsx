/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { SortAscendingOutline, SortDescendingOutline, TickOutline } from "@makeplane/propel/icons";
// nerve imports
import { VIEW_SORT_BY_OPTIONS, VIEW_SORTING_KEY_OPTIONS } from "@nerve/constants";
import { useTranslation } from "@nerve/i18n";
import { getButtonStyling } from "@nerve/propel/button";
import type { TViewFiltersSortBy, TViewFiltersSortKey } from "@nerve/types";
import { CustomMenu } from "@nerve/ui";

type Props = {
  onChange: (value: { key?: TViewFiltersSortKey; order?: TViewFiltersSortBy }) => void;
  sortBy: TViewFiltersSortBy;
  sortKey: TViewFiltersSortKey;
  isMobile?: boolean;
};

export function ViewOrderByDropdown(props: Props) {
  const { onChange, sortBy, sortKey, isMobile = false } = props;
  const { t } = useTranslation();

  const chosen = VIEW_SORTING_KEY_OPTIONS.find((option) => sortKey === option.key);
  const label = chosen ? t(chosen.i18n_label) : "";
  const isDescending = sortBy === "desc";

  const buttonClassName = isMobile
    ? "flex items-center text-13 text-secondary gap-2 w-full"
    : getButtonStyling("secondary", "lg");

  const Icon = isDescending ? SortDescendingOutline : SortAscendingOutline;
  return (
    <CustomMenu
      ariaLabel={`${t("common.order_by.label")}: ${label}`}
      customButton={
        <span className={buttonClassName}>
          {!isMobile && <Icon className="size-3" aria-hidden="true" />}
          <span className="shrink-0">{label}</span>
        </span>
      }
      placement="bottom-end"
      className="flex w-full justify-center"
      maxHeight="lg"
      closeOnSelect
    >
      {VIEW_SORTING_KEY_OPTIONS.map((option) => (
        <CustomMenu.MenuItem
          key={option.key}
          className="flex items-center justify-between gap-2"
          onClick={() =>
            onChange({
              key: option.key as TViewFiltersSortKey,
            })
          }
        >
          {t(option.i18n_label)}
          {sortKey === option.key && <TickOutline className="h-3 w-3" />}
        </CustomMenu.MenuItem>
      ))}
      <hr className="my-2 border-subtle" />
      {VIEW_SORT_BY_OPTIONS.map((option) => {
        const isSelected = (option.key === "asc" && !isDescending) || (option.key === "desc" && isDescending);
        return (
          <CustomMenu.MenuItem
            key={option.key}
            className="flex items-center justify-between gap-2"
            onClick={() => {
              if (!isSelected)
                onChange({
                  order: option.key as TViewFiltersSortBy,
                });
            }}
          >
            {t(option.i18n_label)}
            {isSelected && <TickOutline className="h-3 w-3" />}
          </CustomMenu.MenuItem>
        );
      })}
    </CustomMenu>
  );
}
