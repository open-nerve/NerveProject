/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { Issue } from "@nerve/api-client";

import { useLayoutEffect, useRef } from "react";
import { observer } from "mobx-react";
import { useNavigate, useParams } from "react-router";
// nerve imports
import { EIssuesStoreType } from "@nerve/types";
// components
import { DialogsOfPlace } from "@/components/common/dialogs-of-place";
import { DeleteIssueModal } from "@/components/issues/delete-issue-modal";
import { CreateUpdateIssueModal } from "@/components/issues/issue-modal/modal";
// hooks
import { useCommandPalette } from "@/hooks/store/use-command-palette";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { isPlanningPageStoreType } from "@/hooks/planning-page-domains";
import { useIssuesActions } from "@/hooks/use-issues-actions";
import { useNumberedWorkItem } from "@/hooks/use-numbered-work-item";
import { usePermissionIdentity } from "@/hooks/use-permission-identity";
import { usePermissionScope } from "@/hooks/use-permission-scope";
// local imports
import { useOwnedDialog } from "./use-owned-dialog";

/** The page that a dialog is of: its project, or the work item that it names by its number. */
type Page = { projectId: string | undefined; workItemIdentifier: string | undefined };

/** What a dialog of the page is of, the user's permission there with it: another, and the dialog is over. */
function useDialogScope({ projectId, workItemIdentifier }: Page): string {
  const { workspaceSlug } = useParams();
  const identity = usePermissionIdentity(workspaceSlug, projectId, { member: true });
  return JSON.stringify([workspaceSlug, projectId ?? workItemIdentifier, workItemIdentifier, identity]);
}

/** Follows a new work item on the page the user is on by then: one made of the page's shows among its sub-work items. */
function useShownAsSubItem(): (created: Issue) => Promise<void> {
  const { workspaceSlug, projectId, workItem: identifier } = useParams();
  const { fetchSubIssues } = useIssueDetail().subIssues;
  const parent = useNumberedWorkItem(identifier);
  const capture = usePermissionScope(workspaceSlug ?? "", projectId, identifier ?? "commands", true);
  const follow = async ({ id, project_id, parent_id }: Issue) => {
    if (!capture()() || !workspaceSlug || !project_id || !id || !parent || parent_id !== parent.id) return;
    await fetchSubIssues(workspaceSlug, project_id, parent.id);
  };
  const latest = useRef(follow);
  useLayoutEffect(() => {
    latest.current = follow;
  });
  return (created) => latest.current(created);
}

const CreateWorkItem = observer(function CreateWorkItem(page: Page) {
  const { isCreateIssueModalOpen, toggleCreateIssueModal, createIssueStoreType, createWorkItemAllowedProjectIds } =
    useCommandPalette();
  const scope = useDialogScope(page);
  const { owns, close } = useOwnedDialog(toggleCreateIssueModal, scope);
  const showAsSubItem = useShownAsSubItem();
  return (
    <CreateUpdateIssueModal
      key={scope}
      kind="create"
      isOpen={isCreateIssueModalOpen}
      onClose={close}
      onCreated={async (created) => {
        if (owns()) await showAsSubItem(created);
      }}
      allowedProjectIds={createWorkItemAllowedProjectIds}
      // a cycle's or a module's page's own entries open it for a work item of the page's cycle or module, of its
      // project (P5b spec 2.5, P6b spec 2.6); any other opening, the app's own included, lets the project be chosen
      isProjectFixed={isPlanningPageStoreType(createIssueStoreType)}
    />
  );
});

const DeleteWorkItem = observer(function DeleteWorkItem(page: Page) {
  const { projectId, workItemIdentifier } = page;
  const { workspaceSlug } = useParams();
  const navigate = useNavigate();
  const { isDeleteIssueModalOpen, toggleDeleteIssueModal } = useCommandPalette();
  const { removeIssue } = useIssuesActions(EIssuesStoreType.PROJECT);
  const workItem = useNumberedWorkItem(workItemIdentifier);
  const scope = useDialogScope(page);
  const { owns, close } = useOwnedDialog(toggleDeleteIssueModal, scope);
  // The numbered route survives a confirmed deletion even though its canonical issue is gone.
  // Scope this host by its route and root-owned permission watermark, not by the entity's presence.
  const capture = usePermissionScope(workspaceSlug ?? "", projectId, workItemIdentifier ?? "commands", true);
  if (!workspaceSlug || !workItem?.project_id) return null;
  const { id, project_id } = workItem;
  const remove = async () => {
    const current = capture();
    await removeIssue(project_id, id);
    if (owns() && current()) navigate(`/${workspaceSlug}/projects/${project_id}/issues`);
  };
  return (
    <DeleteIssueModal
      key={scope}
      handleClose={close}
      isOpen={isDeleteIssueModalOpen}
      data={workItem}
      onSubmit={remove}
    />
  );
});

/**
 * The dialogs of a work item that the commands open, whichever page they are on: a new one, and the deletion of the
 * page's. Their open flags are the command palette store's, which outlives the pages (useOwnedDialog).
 */
export const WorkItemLevelModals = observer(function WorkItemLevelModals() {
  const { projectId, workItem: workItemIdentifier } = useParams();
  const { isCreateIssueModalOpen } = useCommandPalette();
  const page = { projectId, workItemIdentifier };
  return (
    <>
      <DialogsOfPlace place={page} isOpen={isCreateIssueModalOpen}>
        {(opened) => <CreateWorkItem {...opened} />}
      </DialogsOfPlace>
      <DeleteWorkItem {...page} />
    </>
  );
});
