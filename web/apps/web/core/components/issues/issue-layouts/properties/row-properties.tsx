/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { FC } from "react";
import { observer } from "mobx-react";
import { useTranslation } from "@nerve/i18n";
import type { IIssueDisplayProperties } from "@nerve/types";
import { MemberDropdown } from "@/components/dropdowns/member/dropdown";
import { PriorityDropdown } from "@/components/dropdowns/priority";
import { StateDropdown } from "@/components/dropdowns/state/dropdown";
import { useSetChangesOut } from "@/components/issues/use-set-changes-out";
import { usePlatformOS } from "@/hooks/use-platform-os";
import { setChange } from "@/lib/set-change";
import { IssuePropertyLabels } from "./labels";
import { RowAttachments, RowLinks, RowSubWorkItems } from "./row-counts";
import { RowDueDate, RowStartDate } from "./row-dates";
import { RowCycle, RowModules } from "./row-planning-properties";
import { RowControl, type RowPropertyProps } from "./row-property";

function RowState({ issue, disabled, change }: RowPropertyProps) {
  const { isMobile } = usePlatformOS();
  return (
    <RowControl>
      <StateDropdown
        buttonContainerClassName="truncate max-w-40"
        value={issue.state_id}
        onChange={(state_id) => change({ state_id })}
        projectId={issue.project_id}
        disabled={disabled}
        buttonVariant="border-with-text"
        renderByDefault={isMobile}
        showTooltip
      />
    </RowControl>
  );
}

function RowPriority({ issue, disabled, change }: RowPropertyProps) {
  const { isMobile } = usePlatformOS();
  return (
    <RowControl>
      <PriorityDropdown
        value={issue.priority}
        onChange={(priority) => change({ priority })}
        disabled={disabled}
        buttonVariant="border-without-text"
        renderByDefault={isMobile}
        showTooltip
      />
    </RowControl>
  );
}

const RowAssignees = observer(function RowAssignees({ issue, disabled, change }: RowPropertyProps) {
  const { t } = useTranslation();
  const { isMobile } = usePlatformOS();
  const changing = useSetChangesOut(issue.id);
  const assigned = issue.assignee_ids.length > 0;
  return (
    <RowControl>
      <MemberDropdown
        projectId={issue.project_id}
        value={issue.assignee_ids}
        changing={changing}
        onChange={(ids) => change({ assignees: setChange(issue.assignee_ids, ids) })}
        disabled={disabled}
        multiple
        buttonVariant={assigned ? "transparent-without-text" : "border-without-text"}
        buttonClassName={assigned ? "hover:bg-transparent px-0" : ""}
        showTooltip={!assigned}
        placeholder={t("common.assignees")}
        optionsClassName="z-10"
        tooltipContent=""
        renderByDefault={isMobile}
      />
    </RowControl>
  );
});

const RowLabels = observer(function RowLabels({ issue, disabled, send }: RowPropertyProps) {
  const { isMobile } = usePlatformOS();
  const changing = useSetChangesOut(issue.id);
  return (
    <RowControl className="max-w-full">
      <IssuePropertyLabels
        issueName={issue.name}
        projectId={issue.project_id}
        value={issue.label_ids}
        changing={changing}
        // the picker waits for its change, and keeps what was typed in it if that is refused
        onChange={(ids) => send({ labels: setChange(issue.label_ids, ids) })}
        disabled={disabled}
        renderByDefault={isMobile}
        hideDropdownArrow
        maxRender={3}
      />
    </RowControl>
  );
});

/** A property as a row shows it, and whether each row has it: a count shows only where there is something to count. */
type RowProperty = { Property: FC<RowPropertyProps>; inEach: boolean };
/** Every display property as a list's row or a board's card shows it, in their order; null for one it has elsewhere. */
export const ROW_PROPERTIES: Record<keyof IIssueDisplayProperties, RowProperty | null> = {
  // beside the work item's name
  key: null,
  state: { Property: RowState, inEach: true },
  priority: { Property: RowPriority, inEach: true },
  start_date: { Property: RowStartDate, inEach: true },
  due_date: { Property: RowDueDate, inEach: true },
  assignee: { Property: RowAssignees, inEach: true },
  modules: { Property: RowModules, inEach: true },
  cycle: { Property: RowCycle, inEach: true },
  sub_issue_count: { Property: RowSubWorkItems, inEach: false },
  link: { Property: RowLinks, inEach: false },
  attachment_count: { Property: RowAttachments, inEach: false },
  labels: { Property: RowLabels, inEach: true },
  // the table's columns alone
  created_on: null,
  updated_on: null,
};
