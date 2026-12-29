/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { IssueFormData } from "./types";
import { useCallback, useRef, useState } from "react";
import { isEmpty } from "lodash-es";
import { observer } from "mobx-react";
// Nerve imports

import { isEmptyHtmlString } from "@nerve/utils";
import { EModalPosition, EModalWidth, ModalCore } from "@nerve/ui";
// components
import { useUnsentForm } from "@/components/common/leave-guard";
// hooks
import { useEditorReady } from "@/hooks/editor/use-editor-ready";

// local imports
import { ConfirmIssueDiscard } from "../confirm-issue-discard";
import { IssueFormRoot } from "./form";
import type { IssueFormHandle, IssueFormProps } from "./form";

export interface DraftIssueProps extends Omit<IssueFormProps, "handleRef" | "onChanged"> {
  isOpen: boolean;
  isBusy: () => boolean;
}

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

/**
 * The dialog of a work item's form. A new one that may be kept as a draft is asked about before what it holds is lost,
 * with one question: as the user closes the dialog, and as he leaves the page. What nerve has a version of closes
 * unasked; of its changes the page asks, as of any other input (LeaveGuardProvider).
 */
export const DraftIssueLayout = observer(function DraftIssueLayout(props: DraftIssueProps) {
  const { use, onClose, descriptionLoadState = "ready", isOpen, canSaveDraft, isBusy, editorRef } = props;
  const editorReady = useEditorReady();
  // states
  const [issueDiscardModal, setIssueDiscardModal] = useState(false);
  // refs
  const form = useRef<IssueFormHandle>(null);

  // What nerve has is not asked about: only a new one would be lost, unless it is kept as a draft.
  const keepsDraft = !use.isStored && canSaveDraft;
  const holdsNew = useCallback(() => {
    const unsaved = form.current?.unsaved();
    return !!unsaved && !isEmpty(sanitizeChanges(unsaved));
  }, []);
  const [holds, setHolds] = useState(false);
  const readHolds = useCallback(
    () => setHolds(keepsDraft ? holdsNew() : !!form.current?.isEdited()),
    [keepsDraft, holdsNew]
  );
  const [savingToLeave, setSavingToLeave] = useState(false);
  const leaving = useUnsentForm(isOpen && holds, {
    isSending: !!props.pending && !savingToLeave,
    close: onClose,
    asksItself: keepsDraft,
  });

  const requestClose = () => {
    if (isBusy()) return;
    if (descriptionLoadState === "ready" && !editorReady(editorRef.current, "close")) return;
    if (keepsDraft && holdsNew()) setIssueDiscardModal(true);
    else {
      onClose();
      setIssueDiscardModal(false);
    }
  };

  const handleCreateDraftIssue = async () => {
    const unsaved = form.current?.unsaved();
    if (!unsaved || isBusy() || descriptionLoadState !== "ready") return;
    if (!editorReady(editorRef.current, "save")) return;
    setSavingToLeave(!!leaving);
    try {
      await props.onSubmit(unsaved, true, { closeAfterSave: true, onClosing: leaving?.leave });
    } catch {
      /* The command owner retains the form and reports the refusal. */
    }
    setSavingToLeave(false);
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
        isOpen={issueDiscardModal || !!leaving}
        handleClose={() => {
          setIssueDiscardModal(false);
          leaving?.stay();
        }}
        onSaveDraft={handleCreateDraftIssue}
        canSave={descriptionLoadState === "ready"}
        isSaving={!!props.pending}
        onDiscard={() => {
          if (isBusy()) return;
          setIssueDiscardModal(false);
          leaving?.leave();
          onClose();
        }}
      />
      <IssueFormRoot {...props} handleRef={form} onChanged={readHolds} onClose={requestClose} />
    </ModalCore>
  );
});
