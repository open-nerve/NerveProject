/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { PROJECT_CREATED_AT_FILTER_OPTIONS } from "@nerve/constants";
import { useTranslation } from "@nerve/i18n";
import { CloseOutline } from "@makeplane/propel/icons";
import { dateFilterName } from "@/lib/date-filter-name";

type Props = {
  editable: boolean | undefined;
  handleRemove: (val: string) => void;
  values: string[];
};

export const AppliedDateFilters = observer(function AppliedDateFilters(props: Props) {
  const { editable, handleRemove, values } = props;
  const translation = useTranslation();
  const { t } = translation;

  return (
    <>
      {values.map((date) => (
        <div key={date} className="flex items-center gap-1 rounded-sm bg-layer-1 px-1.5 py-1 text-11">
          <span className="normal-case">{dateFilterName(date, PROJECT_CREATED_AT_FILTER_OPTIONS, translation)}</span>
          {editable && (
            <button
              type="button"
              className="grid place-items-center text-tertiary hover:text-secondary"
              onClick={() => handleRemove(date)}
              aria-label={t("common.remove_item", {
                name: dateFilterName(date, PROJECT_CREATED_AT_FILTER_OPTIONS, translation),
              })}
            >
              <CloseOutline height={10} width={10} />
            </button>
          )}
        </div>
      ))}
    </>
  );
});
