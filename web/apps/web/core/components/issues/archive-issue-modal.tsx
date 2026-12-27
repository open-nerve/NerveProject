/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */
import type { Issue } from "@nerve/api-client";
import { useState } from "react";
import { observer } from "mobx-react";
import { useParams } from "react-router";
import { useTranslation } from "@nerve/i18n";
import { Button } from "@nerve/propel/button";
import { TOAST_TYPE, setToast } from "@nerve/propel/toast";
import { EModalPosition, EModalWidth, ModalCore, ModalTitle } from "@nerve/ui";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useProject } from "@/hooks/store/use-project";
import { followInSession } from "@/lib/in-session";
import { usePermissionScope } from "@/hooks/use-permission-scope";
import { useSending } from "@/hooks/use-sending";
import { useRefusedChange } from "@/hooks/use-late-refusal";

type Props = {
  data?: Issue;
  dataId?: string | null | undefined;
  handleClose: () => void;
  isOpen: boolean;
  onSubmit: () => Promise<void>;
  onArchived?: () => void;
};
type Snapshot = { id: string; projectId: string; identifier: string | undefined; sequence: number };

export const ArchiveIssueModal = observer(function ArchiveIssueModal(props: Props) {
  const { data, dataId, ...confirmation } = props;
  const { workspaceSlug } = useParams();
  const { getProjectById } = useProject();
  const {
    issue: { getIssueById },
  } = useIssueDetail();
  const issue = data ?? (dataId ? getIssueById(dataId) : undefined);
  if (!issue || !workspaceSlug || !issue.project_id) return null;
  return (
    <ArchiveConfirmation
      key={JSON.stringify([workspaceSlug, issue.project_id, issue.id, props.isOpen])}
      {...confirmation}
      workspaceSlug={workspaceSlug}
      issue={{
        id: issue.id,
        projectId: issue.project_id,
        identifier: getProjectById(issue.project_id)?.identifier,
        sequence: issue.sequence_id,
      }}
    />
  );
});

function ArchiveConfirmation({
  issue,
  workspaceSlug,
  isOpen,
  handleClose,
  onSubmit,
  onArchived,
}: Omit<Props, "data" | "dataId"> & { workspaceSlug: string; issue: Snapshot }) {
  // One open owns its displayed identity and pending request, even if the canonical issue changes meanwhile.
  const [snapshot] = useState(issue);
  const { sending: isArchiving, isOut, send } = useSending();
  const capture = usePermissionScope(workspaceSlug, snapshot.projectId, snapshot.id);
  const refusedChange = useRefusedChange();
  const { t } = useTranslation();
  const onClose = () => {
    if (!isOut()) handleClose();
  };
  const handleArchiveIssue = () => {
    const current = capture();
    if (!isOpen || !current()) return;
    void send(() =>
      followInSession(async () => onSubmit(), {
        done: () => {
          if (!current()) return;
          setToast({
            type: TOAST_TYPE.SUCCESS,
            title: t("issue.archive.success.label"),
            message: t("issue.archive.success.message"),
          });
          handleClose();
          onArchived?.();
        },
        failed: refusedChange(snapshot.id, current),
      })
    );
  };
  return (
    <ModalCore
      isOpen={isOpen}
      handleClose={isArchiving ? undefined : onClose}
      position={EModalPosition.CENTER}
      width={EModalWidth.LG}
    >
      <div className="px-5 py-4">
        <ModalTitle className="text-18 font-medium 2xl:text-20">
          {t("issue.archive.label")} {snapshot.identifier} {snapshot.sequence}
        </ModalTitle>
        <p className="mt-3 text-13 text-secondary">{t("issue.archive.confirm_message")}</p>
        <div className="mt-3 flex justify-end gap-2">
          <Button variant="secondary" size="lg" disabled={isArchiving} onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button variant="primary" size="lg" onClick={handleArchiveIssue} loading={isArchiving}>
            {isArchiving ? t("common.archiving") : t("common.archive")}
          </Button>
        </div>
      </div>
    </ModalCore>
  );
}
