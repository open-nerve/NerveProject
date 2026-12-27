/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { useTranslation } from "@nerve/i18n";
import { renderFormattedPayloadDate } from "@nerve/utils";
// components
import { DateDropdown } from "@/components/dropdowns/date";
import { MemberDropdown } from "@/components/dropdowns/member/dropdown";
import { PriorityDropdown } from "@/components/dropdowns/priority";
import { IssueLabelSelect } from "@/components/issues/select";
// lib
import { startOfToday } from "@/lib/today";
// local imports
import type { ChangeIntakeForm, IntakeForm } from "./form";

type TIntakeIssueProperties = {
  projectId: string;
  data: IntakeForm;
  change: ChangeIntakeForm;
};

export const IntakeIssueProperties = observer(function IntakeIssueProperties(props: TIntakeIssueProperties) {
  const { projectId, data, change } = props;
  const { t } = useTranslation();

  return (
    <div className="relative flex flex-wrap items-center gap-2">
      {/* priority */}
      <div className="h-7">
        <PriorityDropdown
          value={data.priority}
          onChange={(priority) => change({ priority })}
          buttonVariant="border-with-text"
        />
      </div>

      {/* Assignees */}
      <div className="h-7">
        <MemberDropdown
          projectId={projectId}
          value={data.assignee_ids}
          onChange={(assignee_ids) => change({ assignee_ids })}
          buttonVariant={data.assignee_ids.length > 0 ? "transparent-without-text" : "border-with-text"}
          buttonClassName={data.assignee_ids.length > 0 ? "hover:bg-transparent" : ""}
          placeholder={t("issue.add.assignee")}
          multiple
        />
      </div>

      {/* labels */}
      <div className="h-7">
        <IssueLabelSelect
          issueName={data.name}
          value={data.label_ids}
          onChange={(label_ids) => change({ label_ids })}
          projectId={projectId}
        />
      </div>

      {/* due date */}
      <div className="h-7">
        <DateDropdown
          value={data.target_date || null}
          onChange={(date) => change({ target_date: renderFormattedPayloadDate(date) ?? "" })}
          buttonVariant="border-with-text"
          minDate={startOfToday()}
          placeholder={t("issue.add.due_date")}
        />
      </div>
    </div>
  );
});
