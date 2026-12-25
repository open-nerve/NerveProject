/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { IssueDetail } from "@nerve/api-client";

import { observer } from "mobx-react";
import { CircleDashed } from "lucide-react";
import { AddOutline } from "@makeplane/propel/icons";
import { useTranslation } from "@nerve/i18n";
// types
import type { GroupJoinRefusal, TIssueGroupByOptions } from "@nerve/types";
// components
import { isDialogStore, useCreateDialogRequest } from "@/components/issues/issue-layouts/command-host";
import { GroupAddExisting } from "@/components/issues/issue-layouts/group-add-existing";
import { useGroupName } from "@/components/issues/issue-layouts/group-columns";
// hooks
import { useIssueStoreType } from "@/hooks/use-issue-layout-store";

interface IHeaderGroupByCard {
  groupID: string;
  groupBy: TIssueGroupByOptions;
  icon?: React.ReactNode;
  title: string;
  /** An archived cycle's or module's group, named so (P7b R4). */
  archived?: boolean;
  /** Why nerve refuses a work item's joining the group, which then offers no new work item (P7b R4). */
  refusal?: GroupJoinRefusal;
  count: number;
  issuePayload: Partial<IssueDetail>;
  disableIssueCreation?: boolean;
  isExpanded: boolean;
  handleCollapsedGroups: (value: string) => void;
}

export const HeaderGroupByCard = observer(function HeaderGroupByCard(props: IHeaderGroupByCard) {
  const {
    groupID,
    groupBy,
    icon,
    title,
    archived,
    refusal,
    count,
    issuePayload,
    disableIssueCreation,
    isExpanded,
    handleCollapsedGroups,
  } = props;
  const storeType = useIssueStoreType();
  const requestCreate = useCreateDialogRequest();
  const { t } = useTranslation();
  const { label, caption } = useGroupName(title, archived);
  // what the header adds work items by, its "+" and beside it "add existing" (P7b spec 2.9, R20), on one gate
  const adding = !disableIssueCreation && !refusal;
  const heading = (
    <>
      <span className="line-clamp-1 inline-block truncate font-medium text-primary">{title}</span>
      {caption}
      <span className="pl-2 text-13 font-medium text-tertiary">{count || 0}</span>
      <span className="px-2.5" />
    </>
  );
  return (
    <>
      <div className="group/list-header flex w-full flex-shrink-0 items-center gap-2 py-1.5">
        <div className="grid flex-shrink-0 place-items-center overflow-hidden">
          {icon ?? <CircleDashed className="size-3.5" strokeWidth={2} />}
        </div>

        {groupBy ? (
          <button
            type="button"
            aria-label={label}
            aria-expanded={isExpanded}
            className="relative flex w-full cursor-pointer flex-row items-center gap-1 overflow-hidden rounded-xs text-left"
            onClick={() => handleCollapsedGroups(groupID)}
          >
            {heading}
          </button>
        ) : (
          <div className="relative flex w-full flex-row items-center gap-1 overflow-hidden">{heading}</div>
        )}

        {adding && (
          <button
            type="button"
            aria-label={`${t("create_work_item")}: ${label}`}
            className="flex h-5 w-5 flex-shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-xs transition-all hover:bg-layer-1"
            onClick={() => {
              // the layout's command host holds the dialog: the group goes with its last work item, whoever takes
              // that off the list (P7a spec 2.7, R16)
              if (!requestCreate || !isDialogStore(storeType))
                throw new Error("A group's new work item requires an IssueListCommandHost");
              requestCreate(issuePayload, storeType);
            }}
          >
            <AddOutline width={14} />
          </button>
        )}

        {adding && (
          <GroupAddExisting
            label={label}
            className="flex h-5 w-5 flex-shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-xs transition-all hover:bg-layer-1"
          />
        )}
      </div>
    </>
  );
});
