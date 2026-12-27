/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { CloseOutline, SearchOutline } from "@makeplane/propel/icons";
// nerve imports
import { useTranslation } from "@nerve/i18n";

type Props = {
  /** The search's name, its placeholder too, in the page's language. */
  label: string;
  query: string;
  onSearch: (query: string) => void;
  /** Whether the menu opens on it. */
  focusOnOpen?: boolean;
};

/** The search of a filters' menu, at its top, which narrows the options below; its button empties it. */
export function FilterSearch({ label, query, onSearch, focusOnOpen }: Props) {
  const { t } = useTranslation();
  return (
    <div className="bg-surface-1 p-2.5 pb-0">
      <div className="flex items-center gap-1.5 rounded-sm border-[0.5px] border-subtle bg-surface-2 px-1.5 py-1 text-11">
        <SearchOutline className="text-placeholder" width={12} height={12} aria-hidden="true" />
        <input
          type="text"
          className="w-full bg-surface-2 outline-none placeholder:text-placeholder"
          placeholder={label}
          aria-label={label}
          value={query}
          onChange={(event) => onSearch(event.target.value)}
          // oxlint-disable-next-line jsx_a11y/no-autofocus -- a menu that opens on its search, as a combobox does
          autoFocus={focusOnOpen}
        />
        {query !== "" && (
          <button
            type="button"
            className="grid place-items-center"
            aria-label={t("common.search.clear")}
            onClick={() => onSearch("")}
          >
            <CloseOutline className="text-tertiary" height={12} width={12} aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}
