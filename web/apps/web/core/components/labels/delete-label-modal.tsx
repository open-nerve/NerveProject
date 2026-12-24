/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useRef, useState } from "react";
import { observer } from "mobx-react";
// nerve imports
import type { Label } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
// ui
import { AlertModalCore } from "@nerve/ui";
// components
import { Translated } from "@/components/common/translated";
// hooks
import { useLabel } from "@/hooks/store/use-label";
// local imports
import { useLabelChanges } from "./use-label-changes";

type Props = {
  isOpen: boolean;
  onClose: () => void;
  data: Label | null;
};

export const DeleteLabelModal = observer(function DeleteLabelModal(props: Props) {
  const { isOpen, onClose, data } = props;
  const { getLabelById, getProjectLabelsTree } = useLabel();
  const { remove } = useLabelChanges();
  const { t } = useTranslation();
  // states
  const [isDeleteLoading, setIsDeleteLoading] = useState(false);
  // The label asked about and how many are under it, which nerve deletes with it, as the store has them now. Once the
  // store has it no more (deleted) or the page lets it go (closed), the dialog keeps what it said while it fades out.
  const asked = useRef({ name: "", count: 0 });
  if (data && getLabelById(data.id)) {
    const top = getProjectLabelsTree(data.project_id)?.find((label) => label.id === data.id);
    asked.current = { name: data.name, count: top?.children.length ?? 0 };
  }
  const { name, count } = asked.current;

  const handleClose = () => {
    onClose();
    setIsDeleteLoading(false);
  };

  // Busy, and the dialog not to be dismissed, until the page has followed nerve's answer: it closes once nerve has
  // deleted the label, and stays, its buttons enabled again, when nerve refuses, the reason in a toast.
  const handleDeletion = async () => {
    if (!data) return;
    setIsDeleteLoading(true);
    await remove(data.id, handleClose);
    setIsDeleteLoading(false);
  };

  return (
    <AlertModalCore
      handleClose={handleClose}
      handleSubmit={handleDeletion}
      isSubmitting={isDeleteLoading}
      isOpen={isOpen}
      title={t("project_settings.labels.delete.title")}
      primaryButtonText={{ default: t("delete"), loading: t("deleting") }}
      secondaryButtonText={t("cancel")}
      content={
        <Translated
          i18nKey={
            count > 0 ? "project_settings.labels.delete.body_with_children" : "project_settings.labels.delete.body"
          }
          values={{ name: <span className="font-medium text-primary">{name}</span>, count }}
        />
      }
    />
  );
});
