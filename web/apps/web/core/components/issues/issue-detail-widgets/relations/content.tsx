/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { Issue } from "@nerve/api-client";

import { useState } from "react";
import { observer } from "mobx-react";
// nerve imports
import { Collapsible } from "@makeplane/propel/components/collapsible";
import { useTranslation } from "@nerve/i18n";
import type { TIssueRelationTypes } from "@nerve/types";
import { cn } from "@nerve/utils";
// components
import { CreateUpdateIssueModal } from "@/components/issues/issue-modal/modal";
import { ISSUE_RELATION_OPTIONS } from "@/components/relations";
// hooks
import { useIssueDetail, useIssueDetailModals } from "@/hooks/store/use-issue-detail";
// helper
import { DeleteIssueModal } from "../../delete-issue-modal";
import { RelationIssueList } from "../../relations/issue-list";
import { useLeavingRows } from "../use-leaving-rows";
import { useRelationOperations } from "./helper";
import { DetailResourceError } from "../resource-error";

type Props = {
  workspaceSlug: string;
  issueId: string;
  relations: Record<TIssueRelationTypes, string[]>;
  disabled: boolean;
};

/** The dialog of a row, and the rows there were as it opened: its own is one of them until it is closed. */
type TRowDialog = { kind: "update" | "delete"; issue: Issue; rows: string[] };

export const RelationsCollapsibleContent = observer(function RelationsCollapsibleContent(props: Props) {
  const { workspaceSlug, issueId, relations, disabled = false } = props;
  // nerve hooks
  const { t } = useTranslation();
  // state
  const [rowDialog, setRowDialog] = useState<TRowDialog | null>(null);

  // store hooks
  const {
    relation: { getError, retry, getProjectId },
  } = useIssueDetail();
  const { toggleEditIssueModal, toggleDeleteIssueModal } = useIssueDetailModals();

  // helper
  const issueOperations = useRelationOperations(workspaceSlug, issueId);

  // derived values
  const projectId = getProjectId(issueId);

  // map relations to array
  const relationsArray = (Object.keys(relations) as TIssueRelationTypes[])
    .filter((relationKey) => !!ISSUE_RELATION_OPTIONS[relationKey])
    .map((relationKey) => {
      const issueIds = relations[relationKey];
      const issueRelationOption = ISSUE_RELATION_OPTIONS[relationKey];
      return {
        relationKey: relationKey,
        issueIds: issueIds,
        icon: issueRelationOption?.icon,
        label: issueRelationOption?.i18n_label ? t(issueRelationOption?.i18n_label) : "",
        className: issueRelationOption?.className,
      };
    });

  // filter out relations with no issues
  const filteredRelationsArray = relationsArray.filter((relation) => relation.issueIds.length > 0);
  const rows = filteredRelationsArray.flatMap(({ issueIds }) => issueIds);
  const leavingRows = useLeavingRows(rowDialog?.rows ?? rows);

  const openRowDialog = (kind: TRowDialog["kind"], issue: Issue) => {
    setRowDialog({ kind, issue, rows });
    if (kind === "update") toggleEditIssueModal(true);
    else toggleDeleteIssueModal(true);
  };
  const closeRowDialog = () => {
    setRowDialog(null);
    toggleEditIssueModal(false);
    toggleDeleteIssueModal(false);
  };

  return (
    <div {...leavingRows}>
      <DetailResourceError
        error={getError(issueId)}
        workspaceSlug={workspaceSlug}
        projectId={projectId}
        issueId={issueId}
        retry={() => (projectId ? retry(workspaceSlug, projectId, issueId) : Promise.resolve())}
      />
      <div className="flex flex-col">
        {filteredRelationsArray.map((relation) => (
          <div key={relation.relationKey}>
            <Collapsible
              defaultOpen
              icon={
                relation.icon ? (
                  <span className={cn("flex items-center justify-center rounded p-0.5", relation.className)}>
                    {relation.icon(14)}
                  </span>
                ) : undefined
              }
              trigger={<span className="text-13 leading-5 font-medium">{relation.label}</span>}
            >
              {/* Cancels this nested Collapsible's own panel inset so rows realign under
                  the outer Relations collapsible's single inset instead of stacking two. */}
              <div className="-mx-3">
                <RelationIssueList
                  workspaceSlug={workspaceSlug}
                  issueId={issueId}
                  relationKey={relation.relationKey}
                  issueIds={relation.issueIds}
                  disabled={disabled}
                  openRowDialog={openRowDialog}
                />
              </div>
            </Collapsible>
          </div>
        ))}
      </div>

      {rowDialog?.kind === "delete" && (
        <DeleteIssueModal
          isOpen
          handleClose={closeRowDialog}
          data={rowDialog.issue}
          onSubmit={() => issueOperations.remove(workspaceSlug, rowDialog.issue.project_id, rowDialog.issue.id)}
        />
      )}

      {rowDialog?.kind === "update" && (
        <CreateUpdateIssueModal kind="edit" isOpen onClose={closeRowDialog} data={rowDialog.issue} />
      )}
    </div>
  );
});
