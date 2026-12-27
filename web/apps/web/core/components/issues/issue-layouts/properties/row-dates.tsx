/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { DueDateOutline, StartDateOutline } from "@makeplane/propel/icons";
import type { Issue } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
import type { IIssueDisplayProperties } from "@nerve/types";
import { getDate, renderFormattedPayloadDate } from "@nerve/utils";
import { DateDropdown } from "@/components/dropdowns/date";
import { DateRangeDropdown } from "@/components/dropdowns/date-range";
import { useProjectState } from "@/hooks/store/use-project-state";
import { usePlatformOS } from "@/hooks/use-platform-os";
import { isDue } from "@/lib/today";
import { RowControl, type RowPropertyProps } from "./row-property";

/** Both dates are one control where the work item has both and the display shows both. */
const inOne = (issue: Issue, shown: IIssueDisplayProperties) =>
  Boolean(issue.start_date && issue.target_date && shown.start_date && shown.due_date);

const RowDateRange = observer(function RowDateRange({ issue, disabled, change }: RowPropertyProps) {
  const { t } = useTranslation();
  const { getStateById } = useProjectState();
  const { isMobile } = usePlatformOS();
  return (
    <RowControl>
      <DateRangeDropdown
        value={{ from: getDate(issue.start_date) || undefined, to: getDate(issue.target_date) || undefined }}
        onSelect={({ from, to }) => {
          // a day picked alone waits for the other
          if (!from !== !to) return;
          const start_date = renderFormattedPayloadDate(from) ?? null;
          const target_date = renderFormattedPayloadDate(to) ?? null;
          if (start_date === issue.start_date && target_date === issue.target_date) return;
          change({ start_date, target_date });
        }}
        hideIcon={{
          from: false,
        }}
        isClearable
        mergeDates
        buttonVariant="border-with-text"
        buttonClassName={isDue(issue.target_date, getStateById(issue.state_id)?.group) ? "text-danger-primary" : ""}
        clearIconClassName="text-primary!"
        disabled={disabled}
        renderByDefault={isMobile}
        showTooltip
        renderPlaceholder={false}
        customTooltipHeading={t("issue.date_range")}
      />
    </RowControl>
  );
});

/** The work item's start; with its due date in one control where it has both. */
export function RowStartDate(props: RowPropertyProps) {
  const { issue, shown, disabled, change } = props;
  const { t } = useTranslation();
  const { isMobile } = usePlatformOS();
  if (inOne(issue, shown)) return <RowDateRange {...props} />;
  return (
    <RowControl>
      <DateDropdown
        value={issue.start_date}
        onChange={(date) => change({ start_date: date ? renderFormattedPayloadDate(date) : null })}
        maxDate={getDate(issue.target_date)}
        placeholder={t("common.order_by.start_date")}
        icon={<StartDateOutline className="h-3 w-3 flex-shrink-0" />}
        buttonVariant={issue.start_date ? "border-with-text" : "border-without-text"}
        optionsClassName="z-10"
        disabled={disabled}
        renderByDefault={isMobile}
        showTooltip
        labelClassName="text-caption-sm-regular"
      />
    </RowControl>
  );
}

/** The work item's due date, where its start's control has not both. */
export const RowDueDate = observer(function RowDueDate({ issue, shown, disabled, change }: RowPropertyProps) {
  const { t } = useTranslation();
  const { getStateById } = useProjectState();
  const { isMobile } = usePlatformOS();
  if (inOne(issue, shown)) return null;
  return (
    <RowControl>
      <DateDropdown
        value={issue.target_date}
        onChange={(date) => change({ target_date: date ? renderFormattedPayloadDate(date) : null })}
        minDate={getDate(issue.start_date)}
        placeholder={t("common.order_by.due_date")}
        icon={<DueDateOutline className="h-3 w-3 shrink-0" />}
        buttonVariant={issue.target_date ? "border-with-text" : "border-without-text"}
        buttonClassName={isDue(issue.target_date, getStateById(issue.state_id)?.group) ? "text-danger-primary" : ""}
        clearIconClassName="text-primary!"
        optionsClassName="z-10"
        disabled={disabled}
        renderByDefault={isMobile}
        showTooltip
        labelClassName="text-caption-sm-regular"
      />
    </RowControl>
  );
});
