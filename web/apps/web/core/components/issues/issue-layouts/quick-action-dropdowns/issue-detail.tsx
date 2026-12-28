/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import { useParams } from "react-router";
import { MoreHorizontalOutline } from "@makeplane/propel/icons";
// nerve imports
import { ARCHIVABLE_STATE_GROUPS } from "@nerve/constants";
import { useTranslation } from "@nerve/i18n";

import { EIssuesStoreType } from "@nerve/types";
// hooks
import { useProject } from "@/hooks/store/use-project";
import { useProjectState } from "@/hooks/store/use-project-state";
import { useUserPermissions } from "@/hooks/store/user";
// components
import { useMenuItems } from "@/components/common/menu-commands";
import { QuickActionsMenu } from "@/components/common/quick-actions-menu";
import { ArchiveIssueModal } from "../../archive-issue-modal";
import { DeleteIssueModal } from "../../delete-issue-modal";
import { CreateUpdateIssueModal } from "../../issue-modal/modal";
import { copyOf } from "../command-host";
import type { IQuickActionProps } from "../list/list-view-types";
import { useLinkCommands, type MenuCommands } from "./menu-commands";

type TWorkItemDetailQuickActionProps = IQuickActionProps & {
  toggleEditIssueModal?: (value: boolean) => void;
  toggleDeleteIssueModal?: (value: boolean) => void;
  toggleArchiveIssueModal?: (value: boolean) => void;
  onArchiveConfirmed?: () => void;
};

export const WorkItemDetailQuickActions = observer(function WorkItemDetailQuickActions(
  props: TWorkItemDetailQuickActionProps
) {
  const { t } = useTranslation();
  const {
    issue,
    handleDelete,
    handleArchive,
    onArchiveConfirmed,
    handleRestore,
    portalElement,
    readOnly = false,
    placements = "bottom-end",
    parentRef,
    toggleEditIssueModal,
    toggleDeleteIssueModal,
    toggleArchiveIssueModal,
  } = props;
  // router
  const { workspaceSlug } = useParams();
  // states
  const [copyModal, setCopyModal] = useState(false);
  const [deleteIssueModal, setDeleteIssueModal] = useState(false);
  const [archiveIssueModal, setArchiveIssueModal] = useState(false);
  // store hooks
  const { canDeleteIssue, canWriteIssue } = useUserPermissions();
  const { getStateById } = useProjectState();
  const { getProjectIdentifierById } = useProject();
  // derived values
  const stateDetails = getStateById(issue.state_id);
  const projectIdentifier = getProjectIdentifierById(issue?.project_id);
  // auth
  const isEditingAllowed = !readOnly && !issue.archived_at && canWriteIssue(workspaceSlug, issue);
  const isInArchivableGroup = !!stateDetails && ARCHIVABLE_STATE_GROUPS.includes(stateDetails.group);
  const isDeletingAllowed = (!!issue.archived_at || !readOnly) && canDeleteIssue(workspaceSlug, issue);

  const { openInNewTab } = useLinkCommands(issue, workspaceSlug, projectIdentifier);
  const items = useMenuItems<MenuCommands["detail"]>({
    "make-a-copy":
      isEditingAllowed &&
      (() => {
        setCopyModal(true);
        toggleEditIssueModal?.(true);
      }),
    "open-in-new-tab": openInNewTab,
    archive:
      !!handleArchive &&
      isEditingAllowed &&
      isInArchivableGroup &&
      (() => {
        setArchiveIssueModal(true);
        toggleArchiveIssueModal?.(true);
      }),
    restore:
      !!handleRestore &&
      !!issue.archived_at &&
      canWriteIssue(workspaceSlug, issue) &&
      // whoever gives it has said what came of it
      (() => void handleRestore().catch(() => undefined)),
    delete:
      isDeletingAllowed &&
      (() => {
        setDeleteIssueModal(true);
        toggleDeleteIssueModal?.(true);
      }),
  });

  return (
    <>
      {/* Modals */}
      {handleArchive && (
        <ArchiveIssueModal
          data={issue}
          isOpen={archiveIssueModal}
          handleClose={() => {
            setArchiveIssueModal(false);
            if (toggleArchiveIssueModal) toggleArchiveIssueModal(false);
          }}
          onSubmit={handleArchive}
          onArchived={onArchiveConfirmed}
        />
      )}
      <DeleteIssueModal
        data={issue}
        isOpen={deleteIssueModal}
        handleClose={() => {
          setDeleteIssueModal(false);
          if (toggleDeleteIssueModal) toggleDeleteIssueModal(false);
        }}
        onSubmit={handleDelete}
      />
      <CreateUpdateIssueModal
        kind="copy"
        isOpen={copyModal}
        onClose={() => {
          setCopyModal(false);
          if (toggleEditIssueModal) toggleEditIssueModal(false);
        }}
        data={copyOf(issue, t)}
        sourceIssueId={issue.id}
        storeType={EIssuesStoreType.PROJECT}
        readsDescription={false}
      />

      <QuickActionsMenu
        items={items}
        label={`${t("common.options")}: ${issue.name}`}
        parentRef={parentRef}
        placement={placements}
        customButton={<MoreHorizontalOutline className="size-4" />}
        customButtonClassName="grid size-7 place-items-center rounded-sm hover:bg-layer-1"
        portalElement={portalElement}
      />
    </>
  );
});
