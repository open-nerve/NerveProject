/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { CalendarOutline, DueDateOutline, StartDateOutline } from "@makeplane/propel/icons";
// nerve imports
import type { StateGroup } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
import { cn, renderFormattedDate } from "@nerve/utils";
import { isDue } from "@/lib/today";

type Props = {
  startDate: string | null;
  stateGroup: StateGroup;
  targetDate: string | null;
};

export const WorkItemPreviewCardDate = observer(function WorkItemPreviewCardDate(props: Props) {
  const { startDate, stateGroup, targetDate } = props;
  const { language } = useTranslation();
  // derived values
  const isDateRangeEnabled = Boolean(startDate && targetDate);
  const shouldHighlightDate = isDue(targetDate, stateGroup);

  if (!startDate && !targetDate) return null;

  return (
    <div className="h-full rounded-sm px-1 text-11 text-secondary">
      {isDateRangeEnabled ? (
        <div
          className={cn("flex h-full items-center gap-1", {
            "text-danger-primary": shouldHighlightDate,
          })}
        >
          <CalendarOutline className="size-3 shrink-0" />
          <span>
            {renderFormattedDate(startDate, language)} - {renderFormattedDate(targetDate, language)}
          </span>
        </div>
      ) : startDate ? (
        <div className="flex h-full items-center gap-1">
          <StartDateOutline className="size-3 shrink-0" />
          <span>{renderFormattedDate(startDate, language)}</span>
        </div>
      ) : (
        <div
          className={cn("flex h-full items-center gap-1", {
            "text-danger-primary": shouldHighlightDate,
          })}
        >
          <DueDateOutline className="size-3 shrink-0" />
          <span>{renderFormattedDate(targetDate, language)}</span>
        </div>
      )}
    </div>
  );
});
