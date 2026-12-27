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
// components
import { MemberDropdown } from "@/components/dropdowns/member/dropdown";
import { setChange } from "@/lib/set-change";
import { useSetChangesOut } from "@/components/issues/use-set-changes-out";

type Props = {
  issue: Issue;
  onClose: () => void;
  onChange: (issue: Issue, data: IssueChange) => void;
  disabled: boolean;
};

export const SpreadsheetAssigneeColumn = observer(function SpreadsheetAssigneeColumn(props: Props) {
  const { issue, onChange, disabled, onClose } = props;
  const { t } = useTranslation();
  const changing = useSetChangesOut(issue.id);

  return (
    <div className="h-11 border-b-[0.5px] border-subtle">
      <MemberDropdown
        value={issue?.assignee_ids ?? []}
        changing={changing}
        onChange={(data) => {
          onChange(issue, { assignees: setChange(issue.assignee_ids, data) });
        }}
        projectId={issue?.project_id ?? undefined}
        disabled={disabled}
        multiple
        placeholder={t("assignees")}
        buttonVariant={
          issue?.assignee_ids && issue.assignee_ids.length > 1 ? "transparent-without-text" : "transparent-with-text"
        }
        buttonClassName="text-left rounded-none px-page-x"
        buttonContainerClassName="w-full"
        optionsClassName="z-[9]"
        onClose={onClose}
      />
    </div>
  );
});
