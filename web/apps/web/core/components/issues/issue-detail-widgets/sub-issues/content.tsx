/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { Issue } from "@nerve/api-client";

import { useState } from "react";
import { observer } from "mobx-react";

import { EIssuesStoreType } from "@nerve/types";
// components
import { DeleteIssueModal } from "@/components/issues/delete-issue-modal";
// hooks
import { useIssueDetail, useIssueDetailModals } from "@/hooks/store/use-issue-detail";
// local imports
import { CreateUpdateIssueModal } from "../../issue-modal/modal";
import { useSubIssueOperations } from "./helper";
import { SubIssuesListRoot } from "./issues-list/root";
import { DetailResourceError } from "../resource-error";

type Props = {
  workspaceSlug: string;
  projectId: string;
  parentIssueId: string;
  disabled: boolean;
};

type TRowDialog = { kind: "update" | "delete"; parentIssueId: string; issue: Issue };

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
    subIssues: { getError, retry, subIssuesByIssueId },
  } = useIssueDetail();
  const { toggleEditIssueModal, toggleDeleteIssueModal } = useIssueDetailModals();

  // helpers
  const subIssueOperations = useSubIssueOperations(workspaceSlug, projectId, parentIssueId);
  // The detail loader owns the initial read. This getter also enforces the resource's current read proof.
  const visible = subIssuesByIssueId(parentIssueId) !== undefined;

  // handlers
  const openRowDialog = (kind: TRowDialog["kind"], parentId: string, issue: Issue) => {
    setRowDialog({ kind, parentIssueId: parentId, issue });
    if (kind === "update") toggleEditIssueModal(true);
    else toggleDeleteIssueModal(issue.id);
  };
  const closeRowDialog = () => {
    setRowDialog(null);
    toggleEditIssueModal(false);
    toggleDeleteIssueModal(null);
  };

  return (
    <>
      <DetailResourceError
        error={getError(parentIssueId)}
        workspaceSlug={workspaceSlug}
        projectId={projectId}
        issueId={parentIssueId}
        retry={() => retry(workspaceSlug, projectId, parentIssueId)}
      />
      {visible && (
        <SubIssuesListRoot
          storeType={EIssuesStoreType.PROJECT}
          workspaceSlug={workspaceSlug}
          projectId={projectId}
          parentIssueId={parentIssueId}
          rootIssueId={parentIssueId}
          spacingLeft={6}
          canEdit={!disabled}
          openRowDialog={openRowDialog}
          subIssueOperations={subIssueOperations}
        />
      )}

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
        <CreateUpdateIssueModal isOpen onClose={closeRowDialog} data={rowDialog.issue} />
      )}
    </>
  );
});
