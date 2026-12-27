/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { CycleStatus } from "@nerve/api-client";
import { CYCLE_STATUS } from "@nerve/constants";
import { useTranslation } from "@nerve/i18n";
import { cn } from "@nerve/utils";
// components
import { AppliedFilter } from "@/components/common/applied-filters/applied-filter";

type Props = {
  handleRemove: (status: CycleStatus) => void;
  values: readonly CycleStatus[];
};

/** The statuses a cycles list is filtered by, each by its name in the page, each removable. */
export function AppliedStatusFilters({ handleRemove, values }: Props) {
  const { t } = useTranslation();

  return values.map((status) => {
    const details = CYCLE_STATUS.find((s) => s.value === status);
    return (
      <AppliedFilter
        key={status}
        name={details ? t(details.i18n_title) : status}
        onRemove={() => handleRemove(status)}
        className={cn(details?.bgColor, details?.textColor)}
      />
    );
  });
}
