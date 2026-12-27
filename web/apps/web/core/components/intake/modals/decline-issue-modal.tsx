/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { IssueDetail } from "@nerve/api-client";

// types
import { useTranslation } from "@nerve/i18n";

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

export function DeclineIssueModal(props: Props) {
  const { issue, onClose, onSubmit } = props;
  // states
  const { sending, send } = useSending();
  // store hooks
  const { getProjectById } = useProject();
  const { t } = useTranslation();
  // derived values
  const identifier = `${getProjectById(issue.project_id)?.identifier ?? ""}-${issue.sequence_id}`;

  // nerve's refusal is said by onSubmit, the modal open to try again or cancel
  const handleDecline = () => void send(onSubmit).catch(() => undefined);

  return (
    <AlertModalCore
      handleClose={onClose}
      handleSubmit={handleDecline}
      isSubmitting={sending}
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
