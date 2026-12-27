/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState, type ReactNode } from "react";
// nerve imports
import { useTranslation } from "@nerve/i18n";
// local imports
import { FilterHeader } from "./filter-header";
import { FilterOption } from "./filter-option";

/** How many of a long filter's options show until the person asks for them all. */
const FIRST = 5;

export interface FilterSectionOption {
  key: string;
  /** What it is called, in the page's language. */
  label: string;
  /** What the search finds it by, where that is not its label: the caller, shown as "you", by his name. */
  name?: string;
  icon?: ReactNode;
  checked: boolean;
  /** Turns it on, or off if on. */
  pick: () => void;
}

type Props = {
  /** The filter's name, in the page's language. */
  title: string;
  /** How many of its values are on. */
  chosen: number;
  options: FilterSectionOption[];
  /** The menu's search: the options whose name holds it, whatever the case. */
  searchQuery: string;
  /** The option after those the search finds, which it does not look for itself: days of the person's own. */
  last?: FilterSectionOption;
  /** Whether several may be on at once, as their boxes say; one alone is marked by a circle. */
  multiple?: boolean;
  /** Whether a long list shows its first five until the person asks for all. */
  abridged?: boolean;
};

/** A filter of a filters' menu: its name, which hides or shows its options, and those the menu's search finds. */
export function FilterSection(props: Props) {
  const { title, chosen, options, searchQuery, last, multiple = true, abridged = false } = props;
  const { t } = useTranslation();
  // states
  const [previewEnabled, setPreviewEnabled] = useState(true);
  const [showAll, setShowAll] = useState(false);

  const searched = searchQuery.toLowerCase();
  const found = options.filter(({ name, label }) => (name ?? label).toLowerCase().includes(searched));
  const more = abridged && found.length > FIRST;
  const shown = more && !showAll ? found.slice(0, FIRST) : found;

  return (
    <>
      <FilterHeader
        title={chosen > 0 ? `${title} (${chosen})` : title}
        isPreviewEnabled={previewEnabled}
        handleIsPreviewEnabled={() => setPreviewEnabled(!previewEnabled)}
      />
      {previewEnabled && (
        <div>
          {found.length > 0 ? (
            <>
              {(last ? [...shown, last] : shown).map((option) => (
                <FilterOption
                  key={option.key}
                  isChecked={option.checked}
                  onClick={option.pick}
                  icon={option.icon}
                  title={option.label}
                  multiple={multiple}
                />
              ))}
              {more && (
                <button
                  type="button"
                  className="ml-8 text-11 font-medium text-accent-primary"
                  onClick={() => setShowAll(!showAll)}
                >
                  {t(showAll ? "common.view_less" : "common.view_all")}
                </button>
              )}
            </>
          ) : (
            <p className="text-11 text-placeholder italic">{t("common.search.no_matches_found")}</p>
          )}
        </div>
      )}
    </>
  );
}
