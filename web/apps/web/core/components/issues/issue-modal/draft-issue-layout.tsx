/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { IssueFormData } from "./types";
import { useRef, useState } from "react";
import { isEmpty } from "lodash-es";
import { observer } from "mobx-react";
// Nerve imports

import { isEmptyHtmlString } from "@nerve/utils";
import { EModalPosition, EModalWidth, ModalCore } from "@nerve/ui";
import { useTranslation } from "@nerve/i18n";
import { setToast, TOAST_TYPE } from "@nerve/propel/toast";
// hooks

// local imports
import { ConfirmIssueDiscard } from "../confirm-issue-discard";
import { IssueFormRoot } from "./form";
import type { IssueFormHandle, IssueFormProps } from "./form";

interface DraftIssueProps extends Omit<IssueFormProps, "handleRef"> {
  isOpen: boolean;
  isBusy: () => boolean;
  /** What the form is made of: another, and it is made anew. */
  formKey: string | undefined;
}

export const DraftIssueLayout = observer(function DraftIssueLayout(props: DraftIssueProps) {
  const { use, onClose, descriptionLoadState = "ready", isOpen, canSaveDraft, isBusy, editorRef, formKey } = props;
  const { t } = useTranslation();
  // states
  const [issueDiscardModal, setIssueDiscardModal] = useState(false);
  // refs
  const form = useRef<IssueFormHandle>(null);

  const sanitizeChanges = (changes: IssueFormData): IssueFormData => {
    const sanitizedChanges = { ...changes };
    Object.entries(sanitizedChanges).forEach(([key, value]) => {
      const issueKey = key as keyof IssueFormData;
      if (value === null || value === undefined || value === "") delete sanitizedChanges[issueKey];
      if (typeof value === "object" && isEmpty(value)) delete sanitizedChanges[issueKey];
      if (Array.isArray(value) && value.length === 0) delete sanitizedChanges[issueKey];
      if (issueKey === "project_id") delete sanitizedChanges.project_id;
      if (issueKey === "priority" && value && value === "none") delete sanitizedChanges.priority;
      if (issueKey === "description_html" && changes.description_html && isEmptyHtmlString(changes.description_html))
        delete sanitizedChanges.description_html;
    });
    return sanitizedChanges;
  };

  const requestClose = () => {
    if (isBusy()) return;
    if (descriptionLoadState === "ready" && editorRef.current && !editorRef.current.isEditorReadyToDiscard()) {
      setToast({ type: TOAST_TYPE.ERROR, title: t("error"), message: t("editor_is_not_ready_to_discard_changes") });
      return;
    }
    // What nerve has is not asked about: only a new one would be lost, unless it is kept as a draft.
    const unsaved = use.isStored || !canSaveDraft ? undefined : form.current?.unsaved();
    if (unsaved && !isEmpty(sanitizeChanges(unsaved))) setIssueDiscardModal(true);
    else {
      onClose();
      setIssueDiscardModal(false);
    }
  };

  const handleCreateDraftIssue = async () => {
    const unsaved = form.current?.unsaved();
    if (!unsaved || isBusy() || descriptionLoadState !== "ready") return;
    if (!editorRef.current?.isEditorReadyToDiscard()) {
      setToast({ type: TOAST_TYPE.ERROR, title: t("error"), message: t("editor_is_not_ready_to_discard_changes") });
      return;
    }
    try {
      await props.onSubmit(unsaved, true, { closeAfterSave: true });
    } catch {
      /* The command owner retains the form and reports the refusal. */
    }
  };

  return (
    <ModalCore
      isOpen={isOpen}
      handleClose={requestClose}
      position={EModalPosition.TOP}
      width={EModalWidth.XXXXL}
      className="rounded-lg !bg-transparent shadow-none transition-[width] ease-linear"
    >
      <ConfirmIssueDiscard
        isOpen={issueDiscardModal}
        handleClose={() => setIssueDiscardModal(false)}
        onSaveDraft={handleCreateDraftIssue}
        canSave={descriptionLoadState === "ready"}
        isSaving={!!props.pending}
        onDiscard={() => {
          if (isBusy()) return;
          setIssueDiscardModal(false);
          onClose();
        }}
      />
      <IssueFormRoot {...props} key={formKey} handleRef={form} onClose={requestClose} />
    </ModalCore>
  );
});
