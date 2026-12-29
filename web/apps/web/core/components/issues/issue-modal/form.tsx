// oxlint-disable jsx_a11y/prefer-tag-over-role
/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { pick } from "lodash-es";
import { BLANK, ISSUE_FORM_FIELDS, OWN_FIELDS, fieldsLeft } from "./types";
import type {
  IssueFormCommand,
  IssueFormData,
  IssueFormValues,
  IssueDescriptionLoadState,
  IssueFormSubmitOptions,
  SubmitIssueForm,
} from "./types";
import React, { useState, useRef, useEffect, useImperativeHandle } from "react";
import { observer } from "mobx-react";
import { FormProvider, useForm } from "react-hook-form";
// editor
import type { EditorRefApi } from "@nerve/editor";
// i18n
import { useTranslation } from "@nerve/i18n";
// hooks
import { ModalTitle } from "@nerve/ui";
import type { PlanningListRefusal } from "@/hooks/use-planning-names";
import { useRefusedFocus } from "@/lib/refused-focus";
import type { PlanningDomain } from "@/lib/planning-switch";
// components
import { DirectoryReadError } from "@/components/common/directory-read-error";
import {
  IssueDefaultProperties,
  IssueDescriptionEditor,
  IssueParentTag,
  IssueProjectSelect,
  IssueFormTitleInput,
} from "@/components/issues/issue-modal/components";
import { DraftConflictNotice, DraftGoneNotice } from "./draft-notices";
import { DraftFiles, type DraftContent } from "./draft-files";
import type { StoredDraft } from "./followed-draft";
import { useFormSubmission } from "./form-submission";
import { IssueFormFooter } from "./form-footer";
import type { IssueModalUse } from "./mode";
import { useOwnOfProject } from "./use-own-of-project";
import { useParentIssue } from "./use-parent-issue";

/** What the modal asks of its form as it closes, answered from what the form holds at that moment. */
export type IssueFormHandle = {
  /** The form as a draft would keep it; undefined while the user changed nothing, or has neither title nor description. */
  unsaved: () => IssueFormData | undefined;
  /** Whether the user changed anything of what the form started from. */
  isEdited: () => boolean;
};

export interface IssueFormProps {
  use: IssueModalUse;
  data?: IssueFormData;
  canSaveDraft?: boolean;
  descriptionLoadState?: IssueDescriptionLoadState;
  /** Why the description could not be read, while it could not, and the read again. */
  descriptionError?: unknown;
  onRetryDescription: () => Promise<unknown>;
  issueTitleRef: React.MutableRefObject<HTMLInputElement | null>;
  editorRef: React.RefObject<EditorRefApi | null>;
  handleRef: React.Ref<IssueFormHandle>;
  /** Told as the form is there, and as what it holds changes: its handle reads it then. */
  onChanged: () => void;
  isCreateMoreToggleEnabled: boolean;
  onCreateMoreToggleChange: (value: boolean) => void;
  onClose: () => void;
  onSubmit: SubmitIssueForm;
  /** The command of the form that is out; it takes no other meanwhile. */
  pending?: IssueFormCommand;
  workspaceSlug: string;
  projectId: string | null;
  onPublish?: (values: IssueFormData, options?: Pick<IssueFormSubmitOptions, "onRefused">) => Promise<void>;
  /** A stored draft's files and images; a form without it creates no file request. */
  content?: DraftContent;
  publishBlocked?: boolean;
  /** The stored draft the form edits, as nerve has it by now. */
  stored?: StoredDraft;
  /** nerve has that draft no longer: the form is to be of a new one. */
  onGone: () => void;
  /** Whether the form is of a draft that was published or deleted elsewhere. */
  isGone?: boolean;
  /** Gives the form up for the draft a copy is kept in, which was changed elsewhere since. */
  onLeaveCopy: () => void;
  /** The state of a command that outlives one submission, such as a kept copy. */
  notice?: React.ReactNode;
  /** Whether the modal waits for the lists of the project the form opened with (P7a spec 2.6, re-72 F7). */
  planningLoading?: boolean;
  /** Each of those lists that could not be read: its field says why, with a retry where nerve did not refuse it. */
  planningRefusals?: Partial<Record<PlanningDomain, PlanningListRefusal>>;
}

export const IssueFormRoot = observer(function IssueFormRoot(props: IssueFormProps) {
  const { t } = useTranslation();
  const {
    use,
    data,
    canSaveDraft = false,
    descriptionLoadState = "ready",
    descriptionError,
    onRetryDescription,
    issueTitleRef,
    editorRef,
    handleRef,
    onChanged,
    onClose,
    onSubmit,
    pending,
    onPublish,
    workspaceSlug,
    projectId: defaultProjectId,
    isCreateMoreToggleEnabled,
    onCreateMoreToggleChange,
    content,
    publishBlocked = false,
    stored,
    onGone,
    isGone = false,
    onLeaveCopy,
    notice,
    planningLoading = false,
    planningRefusals,
  } = props;
  const { isDraft, isStored } = use;

  // states: the form's attempts beside its submit (saved to drafts, a draft published), for a refused field's focus
  const [draftSubmitCount, setDraftSubmitCount] = useState(0);

  // form info
  const methods = useForm<IssueFormValues>({
    defaultValues: { ...BLANK, project_id: defaultProjectId, ...pick(data, ISSUE_FORM_FIELDS) },
    reValidateMode: "onChange",
    shouldFocusError: false,
  });
  const {
    formState,
    formState: { isDirty },
    handleSubmit,
    reset,
    watch,
    control,
    getValues,
    setValue,
    getFieldState,
    resetField,
    clearErrors,
    register,
    subscribe,
  } = methods;
  const formRef = useRefusedFocus<HTMLFormElement>(formState.submitCount + draftSubmitCount);
  const submission = useFormSubmission({
    methods,
    use,
    stored,
    onGone,
    data,
    descriptionLoadState,
    editorRef,
    isCreateMoreToggleEnabled,
    onSubmit,
    onPublish,
    pending,
  });
  const { leftProject, backHome, submissionData, handleFormSubmit, handleMoveToProjects } = submission;

  const projectId = watch("project_id");
  // The lists of the project the form opened with, while it holds that project (the fields' and the save's).
  const planningPending = planningLoading && projectId === defaultProjectId;

  // On a change of its project a new work item's form starts over but for a few fields, still edited against what it
  // opened with; a draft's empties those that name something of the project it leaves (fieldsLeft), as edits, which its
  // save sends (P7a spec 2.8, R6): kept, they would have nerve refuse to publish it, and the new project's lists do not
  // show them to be taken out. Back where it was opened, in its project or in none, they are again what it held there
  // (useFollowedDraft): no edits, which its save leaves as they are stored (re-73 M2), unless its own save has stored
  // others meanwhile.
  const previousProject = useRef(projectId);
  useEffect(() => {
    const previous = previousProject.current;
    if (previous === projectId) return;
    previousProject.current = projectId;
    if (isDraft && leftProject()) {
      for (const field of fieldsLeft(previous)) setValue(field, BLANK[field], { shouldDirty: true });
    } else if (isDraft) backHome();
    else if (isDirty)
      reset(
        { ...BLANK, ...pick(getValues(), OWN_FIELDS), project_id: projectId ?? undefined },
        { keepDefaultValues: true }
      );

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  const ownPending = useOwnOfProject(isDraft && leftProject() ? (projectId ?? undefined) : undefined, methods);

  // Each time the lists of the project the form opened with settle (answered, or refused: a retry may answer later),
  // the modal's start of its cycle and modules (data) is what was given that is an option, beside the page's (P7a spec
  // 2.6, re-72 F7): their defaults, not an edit, whether or not fields show them (registered here). A field changed
  // meanwhile keeps its value, a form whose project changed its own.
  const refused = Object.keys(planningRefusals ?? {}).join();
  const planningSettled = useRef(planningLoading ? undefined : refused);
  useEffect(() => {
    if (planningLoading) planningSettled.current = undefined;
    if (planningLoading || planningSettled.current === refused) return;
    planningSettled.current = refused;
    if (getValues("project_id") !== defaultProjectId) return;
    register("cycle_id");
    register("module_ids");
    if (!getFieldState("cycle_id").isDirty) resetField("cycle_id", { defaultValue: data?.cycle_id ?? null });
    if (!getFieldState("module_ids").isDirty) resetField("module_ids", { defaultValue: data?.module_ids ?? [] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planningLoading, refused]);

  // Read from the form's control, not from what it last drew.
  const isEdited = () => ISSUE_FORM_FIELDS.some((field) => getFieldState(field).isDirty);
  useImperativeHandle(handleRef, () => ({
    isEdited,
    unsaved: () => {
      const edited = isEdited();
      const values = getValues();
      const written = !!values.name || (!!values.description_html && values.description_html !== "<p></p>");
      return edited && written ? submissionData(values) : undefined;
    },
  }));

  useEffect(() => {
    onChanged();
    return subscribe({ formState: { values: true, dirtyFields: true }, callback: onChanged });
  }, [subscribe, onChanged]);

  const loadDescription = (html: string) => {
    // A loaded description becomes the field's baseline, preserving all other dirty fields, unless the user edited it.
    if (!getFieldState("description_html").isDirty) resetField("description_html", { defaultValue: html });
  };
  const editDescription = (html: string) => {
    setValue("description_html", html, { shouldDirty: true });
    if (getFieldState("description_html").error) clearErrors("description_html");
  };

  const parentId = watch("parent_id") ?? null;
  const parent = useParentIssue(workspaceSlug, projectId, parentId);

  return (
    <FormProvider {...methods}>
      <div className="flex gap-2 bg-transparent">
        <div className="w-full rounded-lg">
          <form
            ref={formRef}
            onSubmit={handleSubmit((values) => handleFormSubmit(values))}
            className="flex w-full flex-col"
          >
            <div className="rounded-t-lg bg-surface-1 p-5">
              <ModalTitle className="pb-2 text-h4-medium text-secondary">{use.title}</ModalTitle>
              <div className="flex items-center justify-between pt-2 pb-4">
                <div className="flex items-center gap-x-1">
                  <IssueProjectSelect control={control} disabled={use.isProjectFixed} isDraft={isDraft} />
                </div>
              </div>
              {parent && (
                <div className="pb-4">
                  <IssueParentTag control={control} parent={parent} />
                </div>
              )}
              <div className="space-y-1">
                <IssueFormTitleInput
                  control={control}
                  issueTitleRef={issueTitleRef}
                  isDraft={isDraft}
                  formState={formState}
                />
              </div>
            </div>
            <div className="space-y-3 bg-surface-1 pb-4">
              <div className="px-5">
                {descriptionLoadState === "error" ? (
                  <div className="rounded-md border border-danger-subtle py-1.5">
                    <p className="px-3 py-1.5 text-13">{t("entity.fetch.failed", { entity: t("description") })}</p>
                    <DirectoryReadError error={descriptionError} retry={onRetryDescription} />
                  </div>
                ) : (
                  <IssueDescriptionEditor
                    control={control}
                    isDraft={isDraft}
                    descriptionHtmlData={data?.description_html}
                    editorRef={editorRef}
                    images={content?.images}
                    workspaceSlug={workspaceSlug}
                    projectId={projectId}
                    onLoad={loadDescription}
                    onEdit={editDescription}
                  />
                )}
              </div>
              {content?.view ? (
                <div className="px-5">
                  <DraftFiles content={content} publishBlocked={publishBlocked} />
                </div>
              ) : (
                !isStored && (
                  <p className="px-5 text-13 text-secondary">
                    {canSaveDraft
                      ? t("content_files.draft.files_after_save")
                      : t("content_files.draft.files_after_create")}
                  </p>
                )
              )}
              {submission.conflict && (
                <DraftConflictNotice
                  fields={submission.conflict.fields}
                  isOfCopy={!stored}
                  keep={() => {
                    submission.keepEdits();
                    issueTitleRef.current?.focus();
                  }}
                  take={() => {
                    if (!stored) return onLeaveCopy();
                    submission.takeLatest();
                    issueTitleRef.current?.focus();
                  }}
                />
              )}
              {isGone && <DraftGoneNotice />}
              {notice && <div className="px-5 text-13">{notice}</div>}
            </div>
            <div className="rounded-b-lg border-t-[0.5px] border-subtle bg-surface-1 px-4 py-3">
              <div className="pb-3">
                <IssueDefaultProperties
                  control={control}
                  id={isStored ? use.subject : undefined}
                  projectId={projectId}
                  workspaceSlug={workspaceSlug}
                  parentId={parentId}
                  parent={parent}
                  isDraft={isDraft}
                  planningLoading={planningPending}
                  planningRefusals={projectId === defaultProjectId ? planningRefusals : undefined}
                />
              </div>
              <IssueFormFooter
                use={use}
                canSaveDraft={canSaveDraft}
                descriptionLoadState={descriptionLoadState}
                listsLoading={planningPending || ownPending}
                isCreateMoreToggleEnabled={isCreateMoreToggleEnabled}
                onCreateMoreToggleChange={onCreateMoreToggleChange}
                pending={pending}
                onClose={onClose}
                onSaveDraft={async () => {
                  clearErrors();
                  await handleFormSubmit(getValues(), true);
                  setDraftSubmitCount((count) => count + 1);
                }}
                onMoveToProjects={async () => {
                  clearErrors();
                  await handleMoveToProjects();
                  setDraftSubmitCount((count) => count + 1);
                }}
              />
            </div>
          </form>
        </div>
      </div>
    </FormProvider>
  );
});
