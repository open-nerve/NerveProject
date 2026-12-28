/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { Issue } from "@nerve/api-client";

import { useState } from "react";
import { observer } from "mobx-react";

// components
import { DeleteIssueModal } from "@/components/issues/delete-issue-modal";
// hooks
import { useIssueDetail, useIssueDetailModals } from "@/hooks/store/use-issue-detail";
// local imports
import { CreateUpdateIssueModal } from "../../issue-modal/modal";
import { useSubIssueOperations } from "./helper";
import { SubIssuesListRoot } from "./issues-list/root";
import { useSubIssueGroups } from "./issues-list/use-sub-issue-groups";
import { DetailResourceError } from "../resource-error";
import { useLeavingRows } from "../use-leaving-rows";

type Props = {
  workspaceSlug: string;
  projectId: string;
  parentIssueId: string;
  disabled: boolean;
};

/** The dialog of a row, and the rows there were as it opened: its own is one of them until it is closed. */
type TRowDialog = { kind: "update" | "delete"; parentIssueId: string; issue: Issue; rows: string[] };

export function SubIssuesCollapsibleContent(props: Props) {
  return (
    <SubIssuesContent key={JSON.stringify([props.workspaceSlug, props.projectId, props.parentIssueId])} {...props} />
  );
}
const SubIssuesContent = observer(function SubIssuesContent(props: Props) {
  const { workspaceSlug, projectId, parentIssueId, disabled } = props;
  // state
  const [rowDialog, setRowDialog] = useState<TRowDialog | null>(null);
  // store hooks
  const {
    subIssues: { getError, retry, subIssuesByIssueId, subIssueHelpersByIssueId },
  } = useIssueDetail();
  const { toggleEditIssueModal, toggleDeleteIssueModal } = useIssueDetailModals();

  // helpers
  const subIssueOperations = useSubIssueOperations(workspaceSlug, projectId, parentIssueId);

  // the rows shown, from the top down: under one that is expanded its own
  const withItsOwn =
    (parentId: string) =>
    (id: string): string[] => {
      const isExpanded = subIssueHelpersByIssueId(parentId).issue_visibility.includes(id);
      return [id, ...(isExpanded ? (subIssuesByIssueId(id) ?? []) : []).flatMap(withItsOwn(id))];
    };
  const groups = useSubIssueGroups({ workspaceSlug, projectId, parentIssueId, rootIssueId: parentIssueId });
  const rows = groups.flatMap(({ workItemIds }) => workItemIds).flatMap(withItsOwn(parentIssueId));
  const leavingRows = useLeavingRows(rowDialog?.rows ?? rows);

  // handlers
  const openRowDialog = (kind: TRowDialog["kind"], parentId: string, issue: Issue) => {
    setRowDialog({ kind, parentIssueId: parentId, issue, rows });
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
        error={getError(parentIssueId)}
        workspaceSlug={workspaceSlug}
        projectId={projectId}
        issueId={parentIssueId}
        retry={() => retry(workspaceSlug, projectId, parentIssueId)}
      />
      <SubIssuesListRoot
        workspaceSlug={workspaceSlug}
        projectId={projectId}
        parentIssueId={parentIssueId}
        rootIssueId={parentIssueId}
        spacingLeft={6}
        canEdit={!disabled}
        openRowDialog={openRowDialog}
        subIssueOperations={subIssueOperations}
      />

      {rowDialog?.kind === "delete" && (
        <DeleteIssueModal
          isOpen
          handleClose={closeRowDialog}
          data={rowDialog.issue}
          onSubmit={() =>
            subIssueOperations.deleteSubIssue(workspaceSlug, projectId, rowDialog.parentIssueId, rowDialog.issue.id)
          }
          isSubIssue
        />
      )}

      {rowDialog?.kind === "update" && (
        <CreateUpdateIssueModal kind="edit" isOpen onClose={closeRowDialog} data={rowDialog.issue} />
      )}
    </div>
  );
});
