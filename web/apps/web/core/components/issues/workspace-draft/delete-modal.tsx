/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { observer } from "mobx-react";
import type { Draft } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
import { TOAST_TYPE, setToast } from "@nerve/propel/toast";
import { AlertModalCore } from "@nerve/ui";
import { useWorkspaceDraftIssues } from "@/hooks/store/workspace-draft";
import { useRefusalToast } from "@/hooks/use-refusal-toast";
import { usePermissionScope } from "@/hooks/use-permission-scope";
import { useSending } from "@/hooks/use-sending";

type Props = {
  isOpen: boolean;
  handleClose: () => void;
  workspaceSlug: string;
  data: Draft;
  onSubmit: () => Promise<void>;
};
export const DeleteDraftModal = observer(function DeleteDraftModal({
  isOpen,
  handleClose,
  workspaceSlug,
  data,
  onSubmit,
}: Props) {
  const { sending, isOut, send } = useSending();
  const { canRead } = useWorkspaceDraftIssues();
  const scope = usePermissionScope(workspaceSlug, undefined, data.id, "alone");
  const { t } = useTranslation();
  const refuse = useRefusalToast();
  const close = () => {
    if (!isOut()) handleClose();
  };
  const submit = () => {
    const current = scope();
    if (!canRead(workspaceSlug) || !current()) return;
    void send(async () => {
      try {
        await onSubmit();
        if (!current()) return;
        setToast({
          type: TOAST_TYPE.SUCCESS,
          title: t("success"),
          message: t("workspace_draft_issues.toasts.deleted.success"),
        });
        handleClose();
      } catch (error) {
        if (current()) refuse(error);
      }
    });
  };
  if (!canRead(workspaceSlug)) return null;
  return (
    <AlertModalCore
      handleClose={close}
      handleSubmit={submit}
      isSubmitting={sending}
      isOpen={isOpen}
      title={t("workspace_draft_issues.delete_modal.title")}
      content={<>{t("workspace_draft_issues.delete_modal.description")}</>}
      primaryButtonText={{ loading: t("deleting"), default: t("delete") }}
      secondaryButtonText={t("cancel")}
    />
  );
});
