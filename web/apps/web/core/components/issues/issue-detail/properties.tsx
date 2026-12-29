/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { ComponentProps, ComponentType } from "react";
import { observer } from "mobx-react";
// nerve imports
import {
  DueDateOutline,
  LabelsOutline,
  MembersOutline,
  ParentOutline,
  PriorityOutline,
  StartDateOutline,
  StateOutline,
  UserOutline,
} from "@makeplane/propel/icons";
import { useTranslation } from "@nerve/i18n";
import type { IssueChange } from "@nerve/types";
import { cn, getDate, renderFormattedPayloadDate } from "@nerve/utils";
// components
import { SidebarPropertyListItem } from "@/components/common/layout/sidebar/property-list-item";
import { DateDropdown } from "@/components/dropdowns/date";
import { ButtonAvatars } from "@/components/dropdowns/member/avatar";
import { MemberDropdown } from "@/components/dropdowns/member/dropdown";
import { PriorityDropdown } from "@/components/dropdowns/priority";
import { StateDropdown } from "@/components/dropdowns/state/dropdown";
import { IssueParentSelectRoot } from "@/components/issues/parent-select-root";
import { useSetChangesOut } from "@/components/issues/use-set-changes-out";
// hooks
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useMember } from "@/hooks/store/use-member";
import { useProjectState } from "@/hooks/store/use-project-state";
// lib
import { inIntake } from "@/lib/intake/status";
import { setChange } from "@/lib/set-change";
import { isDue } from "@/lib/today";
// local imports
import { IssueLabel } from "./label";
import { IssuePlanningProperties } from "./planning-properties";
import type { TIssueOperations } from "./use-issue-operations";

type RowProps = ComponentProps<typeof SidebarPropertyListItem>;

/** A property's row in the intake: of a fixed height, but the labels', which grows with them (grows). */
function IntakeRow({ icon: Icon, label, grows = false, children }: RowProps & { grows?: boolean }) {
  return (
    <div className={cn("flex items-center gap-2", grows ? "min-h-8" : "h-8")}>
      <div className="flex w-2/5 flex-shrink-0 items-center gap-1 text-13 text-tertiary">
        <Icon className="h-4 w-4 flex-shrink-0" />
        <span>{label}</span>
      </div>
      {grows ? <div className="h-full min-h-8 w-3/5 flex-grow pt-1">{children}</div> : children}
    </div>
  );
}

/** How a panel draws the properties, and which: the detail's sidebar, the peek (a narrow detail's page too), the intake. */
type Look = {
  Row: ComponentType<RowProps>;
  LabelsRow: ComponentType<RowProps>;
  list: string;
  text: string;
  /** A property's control in its row, and what holds the control's button */
  control: string;
  button: string;
  priority: (
    none: boolean
  ) => Pick<
    ComponentProps<typeof PriorityDropdown>,
    "buttonVariant" | "className" | "buttonContainerClassName" | "buttonClassName"
  >;
  /** How many assignees show their names beside their avatars: more show the avatars alone. */
  named: number;
  /**
   * Who created the work item, in a panel that has every property and says when the due date has come. The intake has
   * what a triage decides alone: neither that, nor the start date, the cycle, the modules or the parent.
   */
  creator?: { row?: string; person: string; name?: string };
};

const DETAIL = {
  Row: SidebarPropertyListItem,
  LabelsRow: SidebarPropertyListItem,
  control: "group relative w-full grow",
  button: "w-full text-left h-7.5",
  named: 1,
} as const;

const LOOKS = {
  sidebar: {
    ...DETAIL,
    list: "mt-4 mb-2 space-y-2.5 truncate",
    text: "text-body-xs-regular",
    priority: () => ({
      buttonVariant: "transparent-with-text",
      className: "h-7.5 w-full grow rounded-sm",
      buttonContainerClassName: "size-full text-left",
      buttonClassName: "size-full px-2 py-0.5 whitespace-nowrap [&_svg]:size-3.5",
    }),
    creator: { person: "flex gap-2 px-2" },
  },
  peek: {
    ...DETAIL,
    list: "mt-3 w-full space-y-3",
    text: "text-body-xs-medium",
    priority: (none) => ({
      buttonVariant: "transparent-with-text",
      className: "h-7.5 w-full grow rounded-sm",
      buttonContainerClassName: "w-full text-left h-7.5",
      buttonClassName: cn("text-body-xs-medium whitespace-nowrap [&_svg]:size-3.5", { "text-placeholder": none }),
    }),
    creator: { row: "px-2", person: "contents", name: "text-secondary" },
  },
  intake: {
    Row: IntakeRow,
    LabelsRow: (props) => <IntakeRow {...props} grows />,
    list: "flex flex-col gap-3",
    text: "text-13",
    control: "group relative w-3/5 flex-grow",
    button: "w-full text-left",
    priority: () => ({
      buttonVariant: "border-with-text",
      className: "w-3/5 flex-grow rounded-sm px-2 hover:bg-layer-1",
      buttonContainerClassName: "w-full text-left",
      buttonClassName: "w-min h-auto whitespace-nowrap",
    }),
    named: 0,
  },
} satisfies Record<string, Look>;

/**
 * A date's Clear, out of sight, never gone, until its property is pointed at: it is the keyboard's to reach, and shows
 * then, its ring inside its edge, where the panel does not cut it. Its control is relative, and holds it as that scrolls.
 */
const clear =
  "h-3 w-3 not-group-hover:not-focus-visible:sr-only focus-visible:outline-1 focus-visible:-outline-offset-1 focus-visible:outline-accent-strong";

type Props = {
  look: keyof typeof LOOKS;
  workspaceSlug: string;
  projectId: string;
  issueId: string;
  issueOperations: TIssueOperations;
  disabled: boolean;
};

/** A work item's properties, each changed through the detail's operations, wherever they are drawn. */
export const IssueProperties = observer(function IssueProperties(props: Props) {
  const { look, workspaceSlug, projectId, issueId, issueOperations, disabled } = props;
  const { Row, LabelsRow, list, text, control, button, priority, named, creator }: Look = LOOKS[look];
  const { t } = useTranslation();
  // store hooks
  const {
    issue: { getIssueById, getIssueDetailById },
  } = useIssueDetail();
  const { getUserDetails } = useMember();
  const { getStateById } = useProjectState();
  const changing = useSetChangesOut(issueId);
  // derived values
  const issue = getIssueById(issueId);
  if (!issue) return null;
  const createdBy = creator && issue.created_by_id ? getUserDetails(issue.created_by_id) : undefined;
  const complete = creator !== undefined;
  const { assignee_ids: assigneeIds } = issue;

  // A property's change has no follow-up; the operation says its refusal.
  const update = (change: IssueChange) =>
    void issueOperations.update(workspaceSlug, projectId, issueId, change).catch(() => undefined);

  return (
    <div className={cn(list, { "opacity-60": disabled })}>
      {/* none for a work item in its project's intake, in the project's hidden Triage state (P5b spec R13) */}
      {!inIntake(getIssueDetailById(issueId)) && (
        <Row icon={StateOutline} label={t("common.state")}>
          <StateDropdown
            value={issue.state_id}
            onChange={(stateId) => update({ state_id: stateId })}
            projectId={projectId}
            disabled={disabled}
            buttonVariant="transparent-with-text"
            className={control}
            buttonContainerClassName={button}
            buttonClassName={text}
            dropdownArrow
            dropdownArrowClassName="h-3.5 w-3.5 hidden group-hover:inline"
          />
        </Row>
      )}

      <Row icon={MembersOutline} label={t("common.assignees")}>
        <MemberDropdown
          value={assigneeIds}
          changing={changing}
          onChange={(ids) => update({ assignees: setChange(assigneeIds, ids) })}
          disabled={disabled}
          projectId={projectId}
          placeholder={t("issue.add.assignee")}
          multiple
          buttonVariant={assigneeIds.length > named ? "transparent-without-text" : "transparent-with-text"}
          className={control}
          buttonContainerClassName={button}
          buttonClassName={cn(text, "justify-between", { "text-placeholder": assigneeIds.length === 0 })}
          hideIcon={assigneeIds.length === 0}
          dropdownArrow
          dropdownArrowClassName="h-3.5 w-3.5 hidden group-hover:inline"
        />
      </Row>

      <Row icon={PriorityOutline} label={t("common.priority")}>
        <PriorityDropdown
          value={issue.priority}
          onChange={(value) => update({ priority: value })}
          disabled={disabled}
          {...priority(issue.priority === "none")}
        />
      </Row>

      {createdBy && (
        <Row icon={UserOutline} label={t("common.created_by")} childrenClassName={creator?.row}>
          <div className={creator?.person}>
            <ButtonAvatars userIds={createdBy.id} />
            <span className={cn("grow truncate", text, "leading-5", creator?.name)}>{createdBy.display_name}</span>
          </div>
        </Row>
      )}

      {complete && (
        <Row icon={StartDateOutline} label={t("common.order_by.start_date")}>
          <DateDropdown
            placeholder={t("issue.add.start_date")}
            value={issue.start_date}
            onChange={(day) => update({ start_date: day ? renderFormattedPayloadDate(day) : null })}
            maxDate={getDate(issue.target_date)}
            disabled={disabled}
            buttonVariant="transparent-with-text"
            className={control}
            buttonContainerClassName={button}
            buttonClassName={cn(text, { "text-placeholder": !issue.start_date })}
            hideIcon
            clearIconClassName={clear}
          />
        </Row>
      )}

      <Row icon={DueDateOutline} label={t("common.order_by.due_date")}>
        <DateDropdown
          placeholder={t("issue.add.due_date")}
          value={issue.target_date}
          onChange={(day) => update({ target_date: day ? renderFormattedPayloadDate(day) : null })}
          minDate={getDate(issue.start_date)}
          disabled={disabled}
          buttonVariant="transparent-with-text"
          className={control}
          buttonContainerClassName={button}
          buttonClassName={cn(text, {
            "text-placeholder": !issue.target_date,
            "text-danger-primary": complete && isDue(issue.target_date, getStateById(issue.state_id)?.group),
          })}
          hideIcon
          clearIconClassName={cn(clear, { "text-primary": complete })}
        />
      </Row>

      {complete && (
        <>
          <IssuePlanningProperties
            workspaceSlug={workspaceSlug}
            projectId={projectId}
            issueId={issueId}
            issueOperations={issueOperations}
            disabled={disabled}
          />
          <Row icon={ParentOutline} label={t("common.parent")}>
            <IssueParentSelectRoot
              className="h-7.5 w-full grow"
              workspaceSlug={workspaceSlug}
              projectId={projectId}
              issueId={issueId}
              issueOperations={issueOperations}
              disabled={disabled}
            />
          </Row>
        </>
      )}

      <LabelsRow icon={LabelsOutline} label={t("common.labels")}>
        <IssueLabel workspaceSlug={workspaceSlug} projectId={projectId} issueId={issueId} disabled={disabled} />
      </LabelsRow>
    </div>
  );
});
