/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { DATE_BEFORE_FILTER_OPTIONS } from "@nerve/constants";
import { useTranslation } from "@nerve/i18n";
import { PillButton } from "@makeplane/propel/components/pill";
import { CloseOutline } from "@makeplane/propel/icons";
// components
import { AppliedDateFilters } from "@/components/common/applied-filters/date";
import { AppliedMembersFilters } from "@/components/common/applied-filters/members";
// local imports
import type { ViewListFilters, ViewListValuesKey } from "../view-list-order";
import { NO_VIEW_FILTERS, viewFiltersApplied } from "../view-list-order";

type Props = {
  /** The filters applied to the list. */
  filters: ViewListFilters;
  /** Applies these filters instead. */
  onChange: (filters: ViewListFilters) => void;
};

/** The filters of the list, in the order they show, each by the name its panel gives it (ViewFiltersSelection). */
const FILTERS = [
  { key: "owned_by", i18n_title: "common.created_by" },
  { key: "created_at", i18n_title: "intake_issue.filters.created_at" },
] as const satisfies { key: ViewListValuesKey; i18n_title: string }[];

/**
 * The filters applied to a project's views list (P6a spec 2.3): each filter applied, with its values, each of which
 * the person removes, or the filter whole; the favorites filter (M7/P7 spec 2.6) as one; and a clear of them all.
 * Nothing while the list is not filtered (viewFiltersApplied, which the page reads too).
 */
export function ViewAppliedFiltersList(props: Props) {
  const { filters, onChange } = props;
  const { t } = useTranslation();

  if (!viewFiltersApplied(filters)) return null;
  const applied = FILTERS.filter(({ key }) => filters[key].length > 0);
  const favorites = t("favorites");

  /** The filters without value of the filter of key, or without the filter whole. */
  const remove = (key: ViewListValuesKey, value: string | null) =>
    onChange({ ...filters, [key]: value === null ? [] : filters[key].filter((each) => each !== value) });

  return (
    <div className="flex flex-wrap items-stretch gap-2 bg-surface-1">
      {applied.map(({ key, i18n_title }) => (
        <div
          key={key}
          className="my-auto flex min-h-9 cursor-pointer flex-wrap items-center gap-1.5 rounded-md border border-subtle p-1.5 text-11 text-tertiary hover:text-secondary"
        >
          <span className="text-11 text-tertiary">{t(i18n_title)}</span>
          {key === "created_at" ? (
            <AppliedDateFilters
              presets={DATE_BEFORE_FILTER_OPTIONS}
              handleRemove={(value) => remove(key, value)}
              values={filters[key]}
            />
          ) : (
            <AppliedMembersFilters handleRemove={(value) => remove(key, value)} values={filters[key]} />
          )}
          <button
            type="button"
            className="grid place-items-center text-tertiary hover:text-secondary"
            aria-label={t("common.remove_item", { name: t(i18n_title) })}
            onClick={() => remove(key, null)}
          >
            <CloseOutline height={12} width={12} aria-hidden="true" />
          </button>
        </div>
      ))}
      {filters.favorites && (
        <div className="my-auto flex min-h-9 flex-wrap items-center gap-1.5 rounded-md border border-subtle p-1.5 text-11 text-tertiary">
          <span className="text-11 text-tertiary">{favorites}</span>
          <button
            type="button"
            className="grid place-items-center text-tertiary hover:text-secondary"
            aria-label={t("common.remove_item", { name: favorites })}
            onClick={() => onChange({ ...filters, favorites: false })}
          >
            <CloseOutline height={12} width={12} aria-hidden="true" />
          </button>
        </div>
      )}
      <PillButton
        type="button"
        size="md"
        variant="outline"
        label={t("common.clear_all")}
        endIcon={<CloseOutline height={12} width={12} />}
        onClick={() => onChange(NO_VIEW_FILTERS)}
      />
    </div>
  );
}
