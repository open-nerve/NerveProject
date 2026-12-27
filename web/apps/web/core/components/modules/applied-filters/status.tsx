/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { ModuleStatus } from "@nerve/api-client";
import { MODULE_STATUS } from "@nerve/constants";
import { useTranslation } from "@nerve/i18n";
import { ModuleStatusIcon } from "@nerve/propel/icons";
// components
import { AppliedFilter } from "@/components/common/applied-filters/applied-filter";

type Props = {
  handleRemove: (status: ModuleStatus) => void;
  values: readonly ModuleStatus[];
};

/** The statuses a modules list is filtered by, each by its name in the page, each removable. */
export function AppliedStatusFilters({ handleRemove, values }: Props) {
  const { t } = useTranslation();

  return values.map((status) => {
    const details = MODULE_STATUS.find((s) => s.value === status);
    return (
      <AppliedFilter
        key={status}
        name={details ? t(details.i18n_label) : status}
        icon={<ModuleStatusIcon status={status} height="12px" width="12px" />}
        onRemove={() => handleRemove(status)}
        className="bg-layer-3"
      />
    );
  });
}
