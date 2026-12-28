/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// components
import { ExistingIssuesListModal } from "@/components/core/modals/existing-issues-list-modal";
import type { Outcomes } from "@/lib/settle-each";
// hooks
import { useIssueDetail, useIssueDetailModals } from "@/hooks/store/use-issue-detail";
// local imports
import { IssueLinkCreateUpdateModal } from "../issue-detail/links/create-update-link-modal";
// helpers
import { CreateUpdateIssueModal } from "../issue-modal/modal";
import { useLinkOperations } from "./links/helper";
import { useSubIssueOperations } from "./sub-issues/helper";
import { SessionChangedError } from "@/lib/auth/token-manager";

type Props = {
  workspaceSlug: string;
  projectId: string;
  issueId: string;
};

export const IssueDetailWidgetModals = observer(function IssueDetailWidgetModals(props: Props) {
  const { workspaceSlug, projectId, issueId } = props;
  // store hooks
  const {
    relation: { createRelation },
  } = useIssueDetail();
  const {
    subIssueDialog,
    closeSubIssueDialog,
    isIssueLinkModalOpen,
    isRelationModalOpen,
    toggleIssueLinkModal,
    toggleRelationModal,
    openWidget,
  } = useIssueDetailModals();

  /** The kind of relation that the dialog relates by, while it is open. */
  const relationType = isRelationModalOpen?.issueId === issueId ? isRelationModalOpen.relationType : undefined;

  // helper hooks
  const subIssueOperations = useSubIssueOperations(workspaceSlug, projectId, issueId);
  const handleLinkOperations = useLinkOperations(workspaceSlug, projectId, issueId);

  // handlers
  const addSubIssues = async (parentIssueId: string, ids: readonly string[]): Promise<Outcomes> => {
    await subIssueOperations.addSubIssue(workspaceSlug, projectId, parentIssueId, [...ids]);
    openWidget("sub-work-items");
    return { confirmedIds: ids, failures: [] };
  };

  const handleExistingIssueModalOnSubmit = async (ids: readonly string[]): Promise<Outcomes> => {
    if (!relationType) throw new SessionChangedError();
    await createRelation(workspaceSlug, projectId, issueId, relationType, [...ids]);
    openWidget("relations");
    return { confirmedIds: ids, failures: [] };
  };

  return (
    <>
      <IssueLinkCreateUpdateModal
        workspaceSlug={workspaceSlug}
        projectId={projectId}
        issueId={issueId}
        isModalOpen={isIssueLinkModalOpen}
        handleOnClose={() => toggleIssueLinkModal(false)}
        linkOperations={handleLinkOperations}
      />

      {subIssueDialog?.kind === "create" && (
        <CreateUpdateIssueModal
          kind="create"
          isOpen
          data={{ parent_id: subIssueDialog.parentIssueId, project_id: projectId }}
          onClose={closeSubIssueDialog}
          onCreated={async () => openWidget("sub-work-items")}
          isProjectFixed
        />
      )}

      {subIssueDialog?.kind === "existing" && (
        <ExistingIssuesListModal
          workspaceSlug={workspaceSlug}
          projectId={projectId}
          isOpen
          handleClose={closeSubIssueDialog}
          searchParams={{ for: "sub_issue", issue_id: subIssueDialog.parentIssueId }}
          handleOnSubmit={(ids) => addSubIssues(subIssueDialog.parentIssueId, ids)}
        />
      )}

      <ExistingIssuesListModal
        workspaceSlug={workspaceSlug}
        projectId={projectId}
        isOpen={!!relationType}
        handleClose={() => toggleRelationModal(null, null)}
        searchParams={{ for: "relation", issue_id: issueId }}
        handleOnSubmit={handleExistingIssueModalOnSubmit}
        workspaceLevelToggle
      />
    </>
  );
});
