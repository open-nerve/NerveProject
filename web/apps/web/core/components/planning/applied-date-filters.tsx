/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// nerve imports
import { DATE_AFTER_FILTER_OPTIONS } from "@nerve/constants";
import { useTranslation } from "@nerve/i18n";
import { CloseOutline } from "@makeplane/propel/icons";
import { dateFilterName } from "@/lib/date-filter-name";

type Props = {
  handleRemove: (option: string) => void;
  values: readonly string[];
};

/** The options a day of a cycles or a modules list is filtered by, each removable. */
export const AppliedDateFilters = observer(function AppliedDateFilters(props: Props) {
  const { handleRemove, values } = props;
  const translation = useTranslation();
  const { t } = translation;

  return (
    <>
      {values.map((date) => (
        <div key={date} className="flex items-center gap-1 rounded-sm bg-layer-3 px-1.5 py-1 text-11">
          <span className="normal-case">{dateFilterName(date, DATE_AFTER_FILTER_OPTIONS, translation)}</span>
          <button
            type="button"
            className="grid place-items-center text-tertiary hover:text-secondary"
            aria-label={t("common.remove_item", { name: dateFilterName(date, DATE_AFTER_FILTER_OPTIONS, translation) })}
            onClick={() => handleRemove(date)}
          >
            <CloseOutline height={10} width={10} aria-hidden="true" />
          </button>
        </div>
      ))}
    </>
  );
});
