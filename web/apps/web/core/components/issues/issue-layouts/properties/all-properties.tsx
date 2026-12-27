/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { Issue } from "@nerve/api-client";

import type { SyntheticEvent } from "react";
import { observer } from "mobx-react";
// icons
import { AttachOutline, DueDateOutline, LinkOutline, StartDateOutline, ViewsOutline } from "@makeplane/propel/icons";
// i18n
import { useTranslation } from "@nerve/i18n";
import { Tooltip } from "@makeplane/propel/components/tooltip";
import type { IIssueDisplayProperties, TIssuePriorities, IssueChange } from "@nerve/types";
// ui
import { getDate, renderFormattedPayloadDate, generateWorkItemLink } from "@nerve/utils";
// components
import { DateDropdown } from "@/components/dropdowns/date";
import { DateRangeDropdown } from "@/components/dropdowns/date-range";
import { MemberDropdown } from "@/components/dropdowns/member/dropdown";
import { PriorityDropdown } from "@/components/dropdowns/priority";
import { StateDropdown } from "@/components/dropdowns/state/dropdown";
// hooks
import { useProject } from "@/hooks/store/use-project";
import { useProjectState } from "@/hooks/store/use-project-state";
import { Link, useParams } from "react-router";
import { usePlatformOS } from "@/hooks/use-platform-os";
import { setChange } from "@/lib/set-change";
import { isDue } from "@/lib/today";
// local components
import { IssuePropertyLabels } from "./labels";
import { useDetailCommand } from "../../issue-detail/use-issue-operations";
import { IssueRowPlanningProperties } from "./row-planning-properties";
import { WithDisplayPropertiesHOC } from "./with-display-properties-HOC";
import { useSetChangesOut } from "@/components/issues/use-set-changes-out";

interface IIssueProperties {
  issue: Issue;
  updateIssue: ((projectId: string | null, issueId: string, data: IssueChange) => Promise<void>) | undefined;
  displayProperties: IIssueDisplayProperties | undefined;
  isReadOnly: boolean;
  className: string;
  activeLayout: string;
}

export const IssueProperties = observer(function IssueProperties(props: IIssueProperties) {
  const { issue, updateIssue, displayProperties, isReadOnly, className } = props;
  // i18n
  const { t } = useTranslation();
  // store hooks
  const { getProjectById } = useProject();
  const { getStateById } = useProjectState();
  const { isMobile } = usePlatformOS();
  const projectDetails = getProjectById(issue.project_id);

  // router
  const { workspaceSlug } = useParams();

  const run = useDetailCommand(workspaceSlug ?? "", issue.project_id, issue.id);
  const send = async (data: IssueChange) => {
    if (updateIssue) await run(() => updateIssue(issue.project_id, issue.id, data));
  };
  const change = (data: IssueChange) => void send(data).catch(() => undefined);
  const changing = useSetChangesOut(issue.id);

  // derived values
  const stateDetails = getStateById(issue.state_id);
  const dueDateColor = isDue(issue.target_date, stateDetails?.group) ? "text-danger-primary" : "";
  const subIssueCount = issue?.sub_issues_count ?? 0;

  const handleState = (stateId: string) => change({ state_id: stateId });
  const handlePriority = (value: TIssuePriorities) => change({ priority: value });
  // The label picker waits for its change, and keeps what was typed in it if that is refused.
  const handleLabel = (ids: string[]) => send({ labels: setChange(issue.label_ids, ids) });
  const handleAssignee = (ids: string[]) => change({ assignees: setChange(issue.assignee_ids, ids) });
  const handleStartDate = (date: Date | null) => change({ start_date: date ? renderFormattedPayloadDate(date) : null });
  const handleTargetDate = (date: Date | null) =>
    change({ target_date: date ? renderFormattedPayloadDate(date) : null });

  const workItemLink =
    workspaceSlug && projectDetails?.identifier && Number.isSafeInteger(issue.sequence_id) && issue.sequence_id > 0
      ? generateWorkItemLink({
          workspaceSlug,
          projectId: issue.project_id,
          issueId: issue.id,
          projectIdentifier: projectDetails.identifier,
          sequenceId: issue.sequence_id,
        })
      : null;
  const countLabel = `${t("common.sub_work_items")}: ${subIssueCount}`;
  const countClassName =
    "flex h-5 flex-shrink-0 items-center justify-center gap-2 overflow-hidden rounded-sm border-[0.5px] border-strong px-2.5 py-1";
  const countContent = (
    <>
      <ViewsOutline className="h-3 w-3 flex-shrink-0" />
      <span className="text-caption-sm-regular">{subIssueCount}</span>
    </>
  );

  if (!displayProperties || !issue.project_id) return null;

  // date range is enabled only when both dates are available and both dates are enabled
  const isDateRangeEnabled: boolean = Boolean(
    issue.start_date && issue.target_date && displayProperties.start_date && displayProperties.due_date
  );

  const minDate = getDate(issue.start_date);
  const maxDate = getDate(issue.target_date);

  // oxlint-disable-next-line unicorn/consistent-function-scoping
  const handleEventPropagation = (e: SyntheticEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
  };

  return (
    <div className={className}>
      {/* basic properties */}
      {/* state */}
      <WithDisplayPropertiesHOC displayProperties={displayProperties} displayPropertyKey="state">
        {/* oxlint-disable-next-line jsx_a11y/click-events-have-key-events oxlint-disable-next-line jsx_a11y/no-static-element-interactions */}
        <div className="h-5" onFocus={handleEventPropagation} onClick={handleEventPropagation}>
          <StateDropdown
            buttonContainerClassName="truncate max-w-40"
            value={issue.state_id}
            onChange={handleState}
            projectId={issue.project_id}
            disabled={isReadOnly}
            buttonVariant="border-with-text"
            renderByDefault={isMobile}
            showTooltip
          />
        </div>
      </WithDisplayPropertiesHOC>

      {/* priority */}
      <WithDisplayPropertiesHOC displayProperties={displayProperties} displayPropertyKey="priority">
        {/* oxlint-disable-next-line jsx_a11y/click-events-have-key-events oxlint-disable-next-line jsx_a11y/no-static-element-interactions */}
        <div className="h-5" onFocus={handleEventPropagation} onClick={handleEventPropagation}>
          <PriorityDropdown
            value={issue?.priority}
            onChange={handlePriority}
            disabled={isReadOnly}
            buttonVariant="border-without-text"
            renderByDefault={isMobile}
            showTooltip
          />
        </div>
      </WithDisplayPropertiesHOC>

      {/* merged dates */}
      <WithDisplayPropertiesHOC
        displayProperties={displayProperties}
        displayPropertyKey={["start_date", "due_date"]}
        shouldRenderProperty={() => isDateRangeEnabled}
      >
        {/* oxlint-disable-next-line jsx_a11y/click-events-have-key-events oxlint-disable-next-line jsx_a11y/no-static-element-interactions */}
        <div className="h-5" onFocus={handleEventPropagation} onClick={handleEventPropagation}>
          <DateRangeDropdown
            value={{
              from: getDate(issue.start_date) || undefined,
              to: getDate(issue.target_date) || undefined,
            }}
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
            buttonVariant={issue.start_date || issue.target_date ? "border-with-text" : "border-without-text"}
            buttonClassName={dueDateColor}
            clearIconClassName="text-primary!"
            disabled={isReadOnly}
            renderByDefault={isMobile}
            showTooltip
            renderPlaceholder={false}
            customTooltipHeading={t("issue.date_range")}
          />
        </div>
      </WithDisplayPropertiesHOC>

      {/* start date */}
      <WithDisplayPropertiesHOC
        displayProperties={displayProperties}
        displayPropertyKey="start_date"
        shouldRenderProperty={() => !isDateRangeEnabled}
      >
        {/* oxlint-disable-next-line jsx_a11y/click-events-have-key-events oxlint-disable-next-line jsx_a11y/no-static-element-interactions */}
        <div className="h-5" onFocus={handleEventPropagation} onClick={handleEventPropagation}>
          <DateDropdown
            value={issue.start_date ?? null}
            onChange={handleStartDate}
            maxDate={maxDate}
            placeholder={t("common.order_by.start_date")}
            icon={<StartDateOutline className="h-3 w-3 flex-shrink-0" />}
            buttonVariant={issue.start_date ? "border-with-text" : "border-without-text"}
            optionsClassName="z-10"
            disabled={isReadOnly}
            renderByDefault={isMobile}
            showTooltip
            labelClassName="text-caption-sm-regular"
          />
        </div>
      </WithDisplayPropertiesHOC>

      {/* target/due date */}
      <WithDisplayPropertiesHOC
        displayProperties={displayProperties}
        displayPropertyKey="due_date"
        shouldRenderProperty={() => !isDateRangeEnabled}
      >
        {/* oxlint-disable-next-line jsx_a11y/click-events-have-key-events oxlint-disable-next-line jsx_a11y/no-static-element-interactions */}
        <div className="h-5" onFocus={handleEventPropagation} onClick={handleEventPropagation}>
          <DateDropdown
            value={issue?.target_date ?? null}
            onChange={handleTargetDate}
            minDate={minDate}
            placeholder={t("common.order_by.due_date")}
            icon={<DueDateOutline className="h-3 w-3 shrink-0" />}
            buttonVariant={issue.target_date ? "border-with-text" : "border-without-text"}
            buttonClassName={dueDateColor}
            clearIconClassName="text-primary!"
            optionsClassName="z-10"
            disabled={isReadOnly}
            renderByDefault={isMobile}
            showTooltip
            labelClassName="text-caption-sm-regular"
          />
        </div>
      </WithDisplayPropertiesHOC>

      {/* assignee */}
      <WithDisplayPropertiesHOC displayProperties={displayProperties} displayPropertyKey="assignee">
        {/* oxlint-disable-next-line jsx_a11y/click-events-have-key-events oxlint-disable-next-line jsx_a11y/no-static-element-interactions */}
        <div className="h-5" onFocus={handleEventPropagation} onClick={handleEventPropagation}>
          <MemberDropdown
            projectId={issue?.project_id}
            value={issue?.assignee_ids}
            changing={changing}
            onChange={handleAssignee}
            disabled={isReadOnly}
            multiple
            buttonVariant={issue.assignee_ids?.length > 0 ? "transparent-without-text" : "border-without-text"}
            buttonClassName={issue.assignee_ids?.length > 0 ? "hover:bg-transparent px-0" : ""}
            showTooltip={issue?.assignee_ids?.length === 0}
            placeholder={t("common.assignees")}
            optionsClassName="z-10"
            tooltipContent=""
            renderByDefault={isMobile}
          />
        </div>
      </WithDisplayPropertiesHOC>

      {/* modules and cycle */}
      <IssueRowPlanningProperties
        workspaceSlug={workspaceSlug}
        issue={issue}
        project={projectDetails}
        displayProperties={displayProperties}
        isReadOnly={isReadOnly}
        onChange={change}
      />

      {/* sub-issues */}
      <WithDisplayPropertiesHOC
        displayProperties={displayProperties}
        displayPropertyKey="sub_issue_count"
        shouldRenderProperty={(properties) => !!properties.sub_issue_count && !!subIssueCount}
      >
        <Tooltip label={countLabel} disabled={isMobile}>
          {workItemLink ? (
            <Link
              to={workItemLink}
              aria-label={countLabel}
              className={`${countClassName} clickable hover:bg-layer-1`}
              onFocus={(event) => event.stopPropagation()}
              onClick={(event) => event.stopPropagation()}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") event.stopPropagation();
              }}
            >
              {countContent}
            </Link>
          ) : (
            <span className={countClassName}>{countContent}</span>
          )}
        </Tooltip>
      </WithDisplayPropertiesHOC>

      {/* link */}
      <WithDisplayPropertiesHOC
        displayProperties={displayProperties}
        displayPropertyKey="link"
        shouldRenderProperty={(properties) => !!properties.link && !!issue.link_count}
      >
        <Tooltip label={`${t("common.links")}: ${issue.link_count}`} disabled={isMobile}>
          {/* oxlint-disable-next-line jsx_a11y/click-events-have-key-events oxlint-disable-next-line jsx_a11y/no-static-element-interactions */}
          <div
            className="flex h-5 flex-shrink-0 items-center justify-center gap-2 overflow-hidden rounded-sm border-[0.5px] border-strong px-2.5 py-1"
            onFocus={handleEventPropagation}
            onClick={handleEventPropagation}
          >
            <LinkOutline className="h-3 w-3 flex-shrink-0" />
            <div className="text-caption-sm-regular">{issue.link_count}</div>
          </div>
        </Tooltip>
      </WithDisplayPropertiesHOC>

      {/* attachments: information only, so a click still opens the work item like the rest of the row */}
      <WithDisplayPropertiesHOC
        displayProperties={displayProperties}
        displayPropertyKey="attachment_count"
        shouldRenderProperty={(properties) => !!properties.attachment_count && !!issue.attachment_count}
      >
        <Tooltip label={`${t("content_files.title")}: ${issue.attachment_count}`} disabled={isMobile}>
          <span className={countClassName}>
            <AttachOutline className="h-3 w-3 flex-shrink-0" aria-hidden="true" />
            <span className="sr-only">{t("content_files.title")}</span>
            <span className="text-caption-sm-regular">{issue.attachment_count}</span>
          </span>
        </Tooltip>
      </WithDisplayPropertiesHOC>

      {/* label */}
      <WithDisplayPropertiesHOC displayProperties={displayProperties} displayPropertyKey="labels">
        {/* oxlint-disable-next-line jsx_a11y/click-events-have-key-events oxlint-disable-next-line jsx_a11y/no-static-element-interactions */}
        <div className="max-w-full" onFocus={handleEventPropagation} onClick={handleEventPropagation}>
          <IssuePropertyLabels
            issueName={issue.name}
            projectId={issue?.project_id || null}
            value={issue?.label_ids || []}
            changing={changing}
            onChange={handleLabel}
            disabled={isReadOnly}
            renderByDefault={isMobile}
            hideDropdownArrow
            maxRender={3}
          />
        </div>
      </WithDisplayPropertiesHOC>
    </div>
  );
});
