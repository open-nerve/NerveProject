/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import React from "react";
import { observer } from "mobx-react";
// nerve imports
import { CloseOutline } from "@makeplane/propel/icons";
import { useTranslation } from "@nerve/i18n";
import type { IFilterInstance } from "@nerve/shared-state";
import type { TExternalFilter, TFilterProperty } from "@nerve/types";

interface FilterItemCloseButtonProps<P extends TFilterProperty, E extends TExternalFilter> {
  conditionId: string;
  filter: IFilterInstance<P, E>;
}

export const FilterItemCloseButton = observer(function FilterItemCloseButton<
  P extends TFilterProperty,
  E extends TExternalFilter,
>(props: FilterItemCloseButtonProps<P, E>) {
  const { conditionId, filter } = props;
  const { t } = useTranslation();

  const handleRemoveFilter = () => {
    filter.removeCondition(conditionId);
  };

  // the keyboard's ring inside its edge, as the condition's other controls': the condition's box would cut one outside
  return (
    <button
      onClick={handleRemoveFilter}
      className="bg-layer-transparent px-1.5 text-placeholder hover:bg-layer-transparent-hover hover:text-tertiary focus-visible:outline-1 focus-visible:-outline-offset-1 focus-visible:outline-accent-strong"
      type="button"
      aria-label={t("common.filter_options.remove")}
    >
      <CloseOutline className="size-3.5" />
    </button>
  );
});
