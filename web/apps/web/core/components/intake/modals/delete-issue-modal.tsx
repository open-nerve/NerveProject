/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { IssueDetail } from "@nerve/api-client";

import { observer } from "mobx-react";
// types
import { useTranslation } from "@nerve/i18n";
import { TOAST_TYPE, setToast } from "@nerve/propel/toast";

// ui
import { AlertModalCore } from "@nerve/ui";
// hooks
import { useProject } from "@/hooks/store/use-project";
import { useSending } from "@/hooks/use-sending";

type Props = {
  issue: IssueDetail;
  onClose: () => void;
  onSubmit: () => Promise<void>;
};

export const DeleteIntakeIssueModal = observer(function DeleteIntakeIssueModal({ issue, onClose, onSubmit }: Props) {
  // states
  const { sending, send } = useSending();
  // store hooks
  const { getProjectById } = useProject();
  const { t } = useTranslation();
  // derived values
  const identifier = `${getProjectById(issue.project_id)?.identifier ?? ""}-${issue.sequence_id}`;

  // Once nerve has deleted the work item, the selection leaves it and the modal goes with it; a refusal, said by
  // onSubmit through the refusal toast, leaves the modal open, the focus in it, to try again or cancel, but for one
  // saying the work item is gone from the intake, on which the selection leaves it, the modal with it.
  const handleDelete = async () => {
    try {
      await onSubmit();
    } catch {
      return;
    }
    setToast({ type: TOAST_TYPE.SUCCESS, title: t("success"), message: t("intake_issue.modals.delete.success") });
  };

  return (
    <AlertModalCore
      handleClose={onClose}
      handleSubmit={() => void send(handleDelete)}
      isSubmitting={sending}
      isOpen
      title={t("intake_issue.modals.delete.title")}
      // the pending and snoozed work items the page offers to delete are deleted, their intake rows with them
      content={t("intake_issue.modals.delete.content", { identifier })}
      primaryButtonText={{ loading: t("deleting"), default: t("delete") }}
      secondaryButtonText={t("common.cancel")}
    />
  );
});
