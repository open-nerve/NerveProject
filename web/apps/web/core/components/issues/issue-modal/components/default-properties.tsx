/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { IssueFormValues } from "../types";
import { useState, type ComponentProps } from "react";
import { observer } from "mobx-react";
import type { Control } from "react-hook-form";
import { Controller, useWatch } from "react-hook-form";
import { useTranslation } from "@nerve/i18n";
import { ParentOutline } from "@makeplane/propel/icons";
// types
import type { Issue } from "@nerve/api-client";
// ui
import { CustomMenu } from "@nerve/ui";
// components
import { IssueDateFields } from "./date-fields";
import { IssuePlanningFields } from "./planning-fields";
import { PropertyField } from "./property-field";
import { MemberDropdown } from "@/components/dropdowns/member/dropdown";
import { PriorityDropdown } from "@/components/dropdowns/priority";
import { StateDropdown } from "@/components/dropdowns/state/dropdown";
import { ParentIssuesListModal } from "@/components/issues/parent-issues-list-modal";
import { IssueLabelSelect } from "@/components/issues/select";
import { IssueIdentifier } from "@/components/issues/issue-detail/issue-identifier";
// hooks
import { useUserPermissions } from "@/hooks/store/user";

type TIssueDefaultPropertiesProps = {
  control: Control<IssueFormValues>;
  id: string | undefined;
  projectId: string | null;
  workspaceSlug: string;
  parentId: string | null;
  /** The parent itself, once the form has it. */
  parent: Issue | undefined;
  isDraft: boolean;
  /** Whether the form waits for its project's lists: its cycle and modules show loading. */
  planningLoading: boolean;
  /** Each of its project's lists that could not be read: its field says why (IssuePlanningFields). */
  planningRefusals?: ComponentProps<typeof IssuePlanningFields>["refusals"];
};

export const IssueDefaultProperties = observer(function IssueDefaultProperties(props: TIssueDefaultPropertiesProps) {
  const { control, id, projectId, workspaceSlug, parentId, parent, isDraft, planningLoading, planningRefusals } = props;
  // states
  const issueName = useWatch({ control, name: "name" });
  const [parentIssueListModalOpen, setParentIssueListModalOpen] = useState(false);
  // store hooks
  const { t } = useTranslation();
  const { can } = useUserPermissions();
  // derived values

  const canCreateLabel = projectId && can("label.create", workspaceSlug, projectId);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <PropertyField control={control} name="state_id">
        {({ value, onChange }, refused) => (
          <StateDropdown
            value={value}
            onChange={onChange}
            projectId={projectId ?? undefined}
            buttonVariant="border-with-text"
            {...refused}
          />
        )}
      </PropertyField>
      <PropertyField control={control} name="priority">
        {({ value, onChange }, refused) => (
          <PriorityDropdown value={value} onChange={onChange} buttonVariant="border-with-text" {...refused} />
        )}
      </PropertyField>
      <PropertyField control={control} name="assignee_ids">
        {({ value, onChange }, refused) => (
          <MemberDropdown
            projectId={projectId ?? undefined}
            value={value}
            onChange={onChange}
            buttonVariant={value?.length > 0 ? "transparent-without-text" : "border-with-text"}
            buttonClassName={value?.length > 0 ? "hover:bg-transparent" : ""}
            placeholder={t("assignees")}
            multiple
            {...refused}
          />
        )}
      </PropertyField>
      <PropertyField control={control} name="label_ids">
        {({ value, onChange }, refused) => (
          <IssueLabelSelect
            issueName={issueName}
            value={value}
            onChange={onChange}
            projectId={projectId ?? undefined}
            createLabelEnabled={!!canCreateLabel}
            {...refused}
          />
        )}
      </PropertyField>
      <IssueDateFields control={control} isDraft={isDraft} />
      <IssuePlanningFields
        control={control}
        workspaceSlug={workspaceSlug}
        projectId={projectId}
        loading={planningLoading}
        refusals={planningRefusals}
      />
      <PropertyField control={control} name="parent_id">
        {({ onChange }, refused) =>
          parentId ? (
            <CustomMenu
              customButton={
                <span className="flex h-full cursor-pointer items-center justify-between gap-1 rounded-sm border-[0.5px] border-strong px-2 py-0.5 text-caption-sm-regular hover:bg-layer-1">
                  {parent ? (
                    <IssueIdentifier projectId={parent.project_id} issueId={parent.id} size="xs" />
                  ) : (
                    <>
                      <ParentOutline className="h-3 w-3 flex-shrink-0" />
                      <span className="whitespace-nowrap">{t("common.parent")}</span>
                    </>
                  )}
                </span>
              }
              placement="bottom-start"
              className="h-full w-full"
              customButtonClassName="h-full"
              {...refused}
            >
              <>
                <CustomMenu.MenuItem className="!p-1" onClick={() => setParentIssueListModalOpen(true)}>
                  {t("change_parent_issue")}
                </CustomMenu.MenuItem>
                <CustomMenu.MenuItem className="!p-1" onClick={() => onChange(null)}>
                  {t("remove_parent_issue")}
                </CustomMenu.MenuItem>
              </>
            </CustomMenu>
          ) : (
            <button
              type="button"
              className="flex h-full cursor-pointer items-center justify-between gap-1 rounded-sm border-[0.5px] border-strong px-2 py-0.5 text-caption-sm-regular hover:bg-layer-1"
              onClick={() => setParentIssueListModalOpen(true)}
            >
              <ParentOutline className="h-3 w-3 flex-shrink-0" />
              <span className="whitespace-nowrap">{t("add_parent")}</span>
            </button>
          )
        }
      </PropertyField>
      <Controller
        control={control}
        name="parent_id"
        render={({ field: { onChange } }) => (
          <ParentIssuesListModal
            isOpen={parentIssueListModalOpen}
            handleClose={() => setParentIssueListModalOpen(false)}
            onChange={(issue) => onChange(issue.id)}
            projectId={projectId ?? undefined}
            issueId={isDraft ? undefined : id}
          />
        )}
      />
    </div>
  );
});
