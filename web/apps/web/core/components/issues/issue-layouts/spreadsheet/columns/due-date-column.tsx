/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { Issue } from "@nerve/api-client";
import type { IssueChange } from "@nerve/types";

import React from "react";
import { observer } from "mobx-react";
import { useTranslation } from "@nerve/i18n";
import { DueDateOutline } from "@makeplane/propel/icons";
// types

import { cn, getDate, renderFormattedPayloadDate } from "@nerve/utils";
// components
import { DateDropdown } from "@/components/dropdowns/date";
// hooks
import { useProjectState } from "@/hooks/store/use-project-state";
import { isDue } from "@/lib/today";

type Props = {
  issue: Issue;
  onClose: () => void;
  onChange: (issue: Issue, data: IssueChange) => void;
  disabled: boolean;
};

export const SpreadsheetDueDateColumn = observer(function SpreadsheetDueDateColumn(props: Props) {
  const { issue, onChange, disabled, onClose } = props;
  const { t } = useTranslation();
  // store hooks
  const { getStateById } = useProjectState();
  // derived values
  const stateDetails = getStateById(issue.state_id);

  return (
    <div className="h-11 border-b-[0.5px] border-subtle">
      <DateDropdown
        value={issue.target_date}
        minDate={getDate(issue.start_date)}
        onChange={(data) => {
          const targetDate = data ? renderFormattedPayloadDate(data) : null;
          onChange(issue, { target_date: targetDate });
        }}
        disabled={disabled}
        placeholder={t("due_date")}
        icon={<DueDateOutline className="h-3 w-3 flex-shrink-0" />}
        buttonVariant="transparent-with-text"
        buttonContainerClassName="w-full"
        buttonClassName={cn("rounded-none px-page-x text-left", {
          "text-danger-primary": isDue(issue.target_date, stateDetails?.group),
        })}
        optionsClassName="z-[9]"
        clearIconClassName="!text-primary"
        onClose={onClose}
      />
    </div>
  );
});
