/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { ChevronDownOutline } from "@makeplane/propel/icons";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import { CustomMenu } from "@nerve/ui";
// services
import type { RecentVisitsFilter } from "@/services/recent-visits/recent-visits.service";

/** The filters, in the menu's order. */
const FILTERS: RecentVisitsFilter[] = ["all", "issue", "project"];
/** Each filter's words. */
const FILTER_WORDS: Record<RecentVisitsFilter, string> = {
  all: "home.recents.filters.all",
  issue: "home.recents.filters.issues",
  project: "home.recents.filters.projects",
};

type Props = {
  /** The widget's title, the start of the button's name. */
  title: string;
  /** The filter chosen, which the button shows. */
  filter: RecentVisitsFilter;
  onChange: (filter: RecentVisitsFilter) => void;
};

/**
 * The Recents' filter (M7/P7 spec 2.9, re-98 m11): a menu (CustomMenu) whose button shows the filter chosen
 * and is named by the widget's title and that filter ("Recents All"): its words alone would not say what it filters,
 * and "Projects" is the sidebar's Projects button's name. Its items choose All, Work items or Projects, by the pointer
 * or by the keyboard (CustomMenu's); the choice is this visit's alone.
 */
export function RecentsFilters({ title, filter, onChange }: Props) {
  const { t } = useTranslation();
  const shown = t(FILTER_WORDS[filter]);

  return (
    <CustomMenu
      ariaLabel={`${title} ${shown}`}
      className="flex w-fit justify-center text-11 text-secondary"
      customButtonClassName="flex gap-1 rounded-sm border border-subtle px-2 py-1 hover:bg-layer-transparent-hover"
      customButton={
        <>
          <span className="my-auto text-13 font-medium">{shown}</span>
          <ChevronDownOutline aria-hidden="true" className="my-auto size-3 text-tertiary" />
        </>
      }
      placement="bottom-end"
      maxHeight="md"
      closeOnSelect
    >
      {FILTERS.map((option) => (
        <CustomMenu.MenuItem
          key={option}
          className="flex items-center gap-2 truncate text-secondary"
          onClick={() => onChange(option)}
        >
          <div className="truncate text-11 font-medium">{t(FILTER_WORDS[option])}</div>
        </CustomMenu.MenuItem>
      ))}
    </CustomMenu>
  );
}
