/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import { formatDateRange, getDate } from "@nerve/utils";

type Props = {
  startDate: Date | string | null | undefined;
  endDate: Date | string | null | undefined;
  className?: string;
};

/** A range of days as formatDateRange writes it in the page's language, what the two share said once; nothing of none. */
export const MergedDateDisplay = observer(function MergedDateDisplay(props: Props) {
  const { startDate, endDate, className = "" } = props;
  const { language } = useTranslation();
  const displayText = formatDateRange(getDate(startDate), getDate(endDate), language);

  if (!displayText) {
    return null;
  }

  return <span className={className}>{displayText}</span>;
});
