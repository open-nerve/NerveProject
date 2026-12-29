/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { IntakeIssueCreate } from "@nerve/api-client";
import type { FormEvent, Ref } from "react";
import { useEffect, useImperativeHandle, useRef, useState } from "react";
import { observer } from "mobx-react";
import { useNavigate } from "react-router";
// nerve imports
import { Switch } from "@makeplane/propel/components/switch";
import type { EditorRefApi } from "@nerve/editor";
import { useTranslation } from "@nerve/i18n";
import { Button } from "@nerve/propel/button";
import { TOAST_TYPE, setToast } from "@nerve/propel/toast";
import { AlertModalCore, ModalTitle } from "@nerve/ui";
import { isEmptyHtmlString } from "@nerve/utils";
// components
import { useUnsentForm } from "@/components/common/leave-guard";
// hooks
import { useEditorReady } from "@/hooks/editor/use-editor-ready";
import { useIntake } from "@/hooks/store/use-intake";
import { useWorkspace } from "@/hooks/store/use-workspace";
// lib
import { useFormRefusal } from "@/hooks/use-form-refusal";
import { useRefusedByTitle } from "@/hooks/use-late-refusal";
import { followInSession } from "@/lib/in-session";
import { useRefusedFocus } from "@/lib/refused-focus";
// local imports
import { intakeAddress } from "../../address";
import type { ChangeIntakeForm, IntakeForm } from "./form";
import { IntakeIssueDescription } from "./issue-description";
import { IntakeIssueProperties } from "./issue-properties";
import { IntakeIssueTitle } from "./issue-title";

/** What the form gives its modal: its close rule, which Escape and the backdrop go through (P5b spec 2.1, R4). */
export type IntakeIssueCreateHandle = { requestClose: () => void };

type TIntakeIssueCreateRoot = {
  workspaceSlug: string;
  projectId: string;
  handleModalClose: () => void;
  /** Called as the submission goes out and as it settles: the modal has no handleClose meanwhile (R28). */
  onSubmittingChange: (submitting: boolean) => void;
  closeRef?: Ref<IntakeIssueCreateHandle>;
};

const EMPTY: IntakeForm = {
  name: "",
  description_html: "",
  priority: "none",
  label_ids: [],
  assignee_ids: [],
  target_date: "",
};

/** The longest name nerve takes, in characters (the contract's IntakeIssueCreate.name). */
const NAME_MAX = 255;

/** A name's length as nerve counts it (the contract; the server trims it first): its characters, trimmed. */
const nameLength = (name: string) => Array.from(name.trim()).length;

/**
 * Whether the form holds something the user would lose by closing it: a name (spaces alone are none), a description
 * with content (one without is still an empty paragraph: isEmptyHtmlString), a priority, an assignee, a label or a due
 * date (R4, R25 (1)).
 */
const isChanged = (data: IntakeForm) =>
  data.name.trim() !== "" ||
  !isEmptyHtmlString(data.description_html) ||
  data.priority !== "none" ||
  data.assignee_ids.length > 0 ||
  data.label_ids.length > 0 ||
  data.target_date !== "";

/**
 * The form of the create modal of a project's intake (P5b spec 2.1). Its one close rule (requestClose), which the
 * modal's Escape and backdrop (handleClose) and Discard go through: not while the submission is out; while the
 * description's editor is built but not ready to discard, it says so (its ref null, the editor's chunk not built yet,
 * holds nothing to lose); a form with changes asks first (the discard confirmation), one without closes. A success
 * closes it directly (or empties it, Create more on). The name follows the contract's rule: a hint under it, too long
 * as one types, blank once a submit is refused; a refused submit, nerve's refusal of the name too, gives it the focus.
 * The follow-ups of the submission are the form's only while it is mounted (R29): Back and Forward leave the page
 * though the dialog cannot close, and a late answer is then another page's, but for a refusal, told by the name.
 */
export const IntakeIssueCreateRoot = observer(function IntakeIssueCreateRoot(props: TIntakeIssueCreateRoot) {
  const { workspaceSlug, projectId, handleModalClose, onSubmittingChange, closeRef } = props;
  // router
  const navigate = useNavigate();
  // refs
  const descriptionEditorRef = useRef<EditorRefApi>(null);
  const mounted = useRef(false);
  // hooks
  const { submit } = useIntake();
  const underName = useFormRefusal(["name"]);
  const refusedCreation = useRefusedByTitle("issue");
  const editorReady = useEditorReady();
  const { getWorkspaceBySlug } = useWorkspace();
  const workspaceId = getWorkspaceBySlug(workspaceSlug)?.id;
  const { t } = useTranslation();
  // states
  const [createMore, setCreateMore] = useState<boolean>(false);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [formData, setFormData] = useState(EMPTY);
  // the name's refusal shown under it until the name is no longer blank: a blank submit's, or nerve's
  const [nameRefusal, setNameRefusal] = useState<string>();
  // each refused submit, which gives the refused name the focus
  const [refusedAttempt, setRefusedAttempt] = useState(0);
  const formRef = useRefusedFocus<HTMLFormElement>(refusedAttempt);
  const change: ChangeIntakeForm = (changed) => setFormData((held) => ({ ...held, ...changed }));

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const setSubmitting = (submitting: boolean) => {
    setFormSubmitting(submitting);
    onSubmittingChange(submitting);
  };

  const requestClose = () => {
    if (formSubmitting) return;
    if (!editorReady(descriptionEditorRef.current, "close")) return;
    if (isChanged(formData)) setDiscarding(true);
    else handleModalClose();
  };
  useImperativeHandle(closeRef, () => ({ requestClose }));
  const leaving = useUnsentForm(isChanged(formData), { isSending: formSubmitting, asksItself: true });

  const refuseName = (message?: string) => {
    if (message !== undefined) setNameRefusal(message);
    setRefusedAttempt((attempt) => attempt + 1);
  };

  const handleFormSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!workspaceId) return;

    const length = nameLength(formData.name);
    if (length === 0 || length > NAME_MAX) {
      refuseName(length === 0 ? t("title_is_required") : undefined);
      return;
    }
    if (!editorReady(descriptionEditorRef.current, "save")) return;

    // nerve takes a day due, or no key for none (IntakeIssueCreate, C10)
    const { target_date, ...rest } = formData;
    const body: IntakeIssueCreate = {
      ...rest,
      description_html: rest.description_html || "<p></p>",
      ...(target_date ? { target_date } : {}),
    };
    const scope = { workspaceSlug, projectID: projectId, workspaceID: workspaceId };
    const shown = () => mounted.current;
    const refused = refusedCreation(body.name, { workspaceSlug, projectID: projectId }, shown, (error) =>
      underName(error, (_name, message) => refuseName(message))
    );
    setSubmitting(true);

    await followInSession(() => submit(scope, body), {
      done: (submitted) => {
        if (!mounted.current) return;
        if (!createMore) {
          navigate(intakeAddress(workspaceSlug, projectId, submitted.id, submitted.intake));
          handleModalClose();
        } else {
          descriptionEditorRef?.current?.clearEditor();
          setFormData(EMPTY);
          setNameRefusal(undefined);
        }
        setToast({ type: TOAST_TYPE.SUCCESS, title: t("toast.success"), message: t("issue_created_successfully") });
      },
      failed: refused,
    });
    setSubmitting(false);
  };

  const nameError = nameLength(formData.name) > NAME_MAX ? t("errors.field.too_long") : nameRefusal;

  if (!workspaceSlug || !projectId || !workspaceId) return <></>;
  return (
    <div className="flex w-full gap-2 bg-transparent">
      <div className="w-full rounded-lg">
        <form ref={formRef} onSubmit={handleFormSubmit} className="flex w-full flex-col">
          <div className="space-y-5 rounded-t-lg bg-surface-1 p-5">
            <div className="flex items-center justify-between gap-2">
              <ModalTitle className="text-18 font-medium text-secondary">{t("intake_issue.modal.title")}</ModalTitle>
            </div>
            <div className="space-y-3">
              <IntakeIssueTitle
                value={formData.name}
                onChange={(name) => {
                  change({ name });
                  if (nameLength(name) > 0) setNameRefusal(undefined);
                }}
                error={nameError}
              />
              <IntakeIssueDescription
                workspaceSlug={workspaceSlug}
                projectId={projectId}
                workspaceId={workspaceId}
                value={formData.description_html}
                onChange={(description_html) => change({ description_html })}
                editorRef={descriptionEditorRef}
                containerClassName="bg-layer-2 border-[0.5px] border-subtle-1 py-3 min-h-[150px]"
              />
              <IntakeIssueProperties projectId={projectId} data={formData} change={change} />
            </div>
          </div>
          <div className="flex items-center justify-between gap-2 rounded-b-lg border-t-[0.5px] border-subtle bg-surface-1 px-5 py-4">
            <div className="inline-flex items-center gap-1.5">
              <Switch
                size="sm"
                checked={createMore}
                onCheckedChange={(checked) => setCreateMore(checked)}
                disabled={formSubmitting}
                aria-label={t("create_more")}
              />
              <span className="text-11">{t("create_more")}</span>
            </div>
            <div className="flex items-center gap-3">
              <Button variant="secondary" size="lg" type="button" disabled={formSubmitting} onClick={requestClose}>
                {t("discard")}
              </Button>
              <Button variant="primary" type="submit" loading={formSubmitting} size="lg">
                {formSubmitting ? t("creating") : t("create_work_item")}
              </Button>
            </div>
          </div>
        </form>
      </div>
      <AlertModalCore
        isOpen={discarding || !!leaving}
        variant="danger"
        title={t("intake_issue.modals.discard.title")}
        content={t("intake_issue.modals.discard.content")}
        primaryButtonText={{ loading: t("discard"), default: t("discard") }}
        secondaryButtonText={t("common.cancel")}
        isSubmitting={false}
        handleClose={() => {
          setDiscarding(false);
          leaving?.stay();
        }}
        handleSubmit={() => {
          setDiscarding(false);
          leaving?.leave();
          handleModalClose();
        }}
      />
    </div>
  );
});
