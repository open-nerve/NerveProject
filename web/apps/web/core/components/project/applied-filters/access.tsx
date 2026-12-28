/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { NETWORK_CHOICES } from "@nerve/constants";
import { useTranslation } from "@nerve/i18n";
// components
import { AppliedFilter } from "@/components/common/applied-filters/applied-filter";

type Props = {
  handleRemove: (val: string) => void;
  values: string[];
};

export function AppliedAccessFilters({ handleRemove, values }: Props) {
  const { t } = useTranslation();

  return values.map((access) => {
    const details = NETWORK_CHOICES.find(({ key }) => String(key) === access);
    return (
      <AppliedFilter
        key={access}
        name={details ? t(details.i18n_label) : ""}
        nameClassName="capitalize"
        onRemove={() => handleRemove(access)}
      />
    );
  });
}
