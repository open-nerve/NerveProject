/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import { isInDateFormat } from "@nerve/utils";
// components
import { DateFilterModal } from "@/components/core/filters/date-filter-modal";
import { FilterSection } from "../filter-menu";

type Props = {
  /** What the days filtered are, in the page's language: the day a cycle starts, or a project was made. */
  title: string;
  /** The days offered by name: the list's own table of them (constants/filter.ts). */
  presets: readonly { i18n_name: string; value: string }[];
  appliedFilters: readonly string[] | null | undefined;
  /** Turns each of the options on, or off if on: a preset alone, or the days of the person's own together. */
  handleUpdate: (options: string[]) => void;
  searchQuery: string;
  /** Whether several may be on at once. */
  multiple?: boolean;
};

/**
 * A filter by a day: the list's presets, and days of the person's own, which a dialog picks (and the option, on, takes
 * off).
 */
export function FilterDate(props: Props) {
  const { title, presets, appliedFilters, handleUpdate, searchQuery, multiple } = props;
  const { t } = useTranslation();
  const [isDateFilterModalOpen, setIsDateFilterModalOpen] = useState(false);

  const applied = appliedFilters ?? [];
  const ownDays = applied.filter((value) => isInDateFormat(value.split(";")[0] ?? ""));

  return (
    <>
      {isDateFilterModalOpen && (
        <DateFilterModal
          handleClose={() => setIsDateFilterModalOpen(false)}
          isOpen={isDateFilterModalOpen}
          onSelect={handleUpdate}
          title={title}
        />
      )}
      <FilterSection
        title={title}
        chosen={applied.length}
        searchQuery={searchQuery}
        multiple={multiple}
        options={presets.map(({ i18n_name, value }) => ({
          key: value,
          label: t(i18n_name),
          checked: applied.includes(value),
          pick: () => handleUpdate([value]),
        }))}
        last={{
          key: "custom",
          label: t("common.filter_options.custom"),
          checked: ownDays.length > 0,
          pick: () => (ownDays.length > 0 ? handleUpdate(ownDays) : setIsDateFilterModalOpen(true)),
        }}
      />
    </>
  );
}
