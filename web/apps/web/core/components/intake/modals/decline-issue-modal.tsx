/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { IssueDetail } from "@nerve/api-client";

import { useState } from "react";
// types
import { useTranslation } from "@nerve/i18n";

// ui
import { AlertModalCore } from "@nerve/ui";
// hooks
import { useProject } from "@/hooks/store/use-project";

type Props = {
  issue: IssueDetail;
  onClose: () => void;
  onSubmit: () => Promise<void>;
};

export function DeclineIssueModal(props: Props) {
  const { issue, onClose, onSubmit } = props;
  // states
  const [isDeclining, setIsDeclining] = useState(false);
  // store hooks
  const { getProjectById } = useProject();
  const { t } = useTranslation();
  // derived values
  const identifier = `${getProjectById(issue.project_id)?.identifier ?? ""}-${issue.sequence_id}`;

  const handleClose = () => {
    setIsDeclining(false);
    onClose();
  };

  const handleDecline = async () => {
    setIsDeclining(true);
    // nerve's refusal is said by onSubmit, the modal open to try again or cancel
    await onSubmit().catch(() => undefined);
    setIsDeclining(false);
  };

  return (
    <AlertModalCore
      handleClose={handleClose}
      handleSubmit={handleDecline}
      isSubmitting={isDeclining}
      isOpen
      title={t("intake_issue.modals.decline.title")}
      content={t("intake_issue.modals.decline.content", { identifier })}
      primaryButtonText={{
        loading: t("declining"),
        default: t("decline"),
      }}
      secondaryButtonText={t("common.cancel")}
    />
  );
}
