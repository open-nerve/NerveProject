/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { pick } from "lodash-es";
import { BLANK, ISSUE_FORM_FIELDS, SETS, fieldsLeft } from "./types";
import type {
  IssueFormCommand,
  IssueFormData,
  IssueFormField,
  IssueFormValues,
  IssueDescriptionLoadState,
  IssueFormSubmitOptions,
  SubmitIssueForm,
} from "./types";
import { useState } from "react";
import type { RefObject } from "react";
import type { UseFormReturn } from "react-hook-form";
// editor
import type { EditorRefApi } from "@nerve/editor";
// i18n
import { useTranslation } from "@nerve/i18n";
import { TOAST_TYPE, setToast } from "@nerve/propel/toast";
import type { IssueSetChanges } from "@nerve/types";
// hooks
import { getChangedIssuefields } from "@nerve/utils";
import { useFormRefusal } from "@/hooks/use-form-refusal";
import { DraftConflict } from "@/lib/draft-input";
import { PROJECT_FIELDS } from "@/lib/project-fields";
import { setChange } from "@/lib/set-change";
import type { IssueModalUse } from "./mode";

type SetValues = Partial<Pick<IssueFormValues, (typeof SETS)[keyof typeof SETS]>>;
/** The changes that make the sets now of those before; none of a set that is as it was. */
const setChanges = (before: SetValues, now: SetValues): IssueSetChanges => {
  const changes: IssueSetChanges = {};
  for (const set of ["labels", "assignees", "modules"] as const) {
    const change = setChange(before[SETS[set]] ?? [], now[SETS[set]] ?? []);
    if (change.add.length > 0 || change.remove.length > 0) changes[set] = change;
  }
  return changes;
};

/** The fields the form shows nerve's refusal under: the cycle's and the modules' too (P7a spec 2.6, R17). */
const FIELDS = ["name", "project_id", "start_date", "target_date", "cycle_id", "module_ids"] as const;
/** An ended cycle only the cycle can be (P7a spec 2.6, R17). */
const TAKEN: Readonly<Record<string, (typeof FIELDS)[number]>> = { "planning.cycle_completed": "cycle_id" };

type FormSubmissionInput = {
  methods: UseFormReturn<IssueFormValues>;
  use: Pick<IssueModalUse, "isDraft" | "isStored" | "subject" | "seed" | "offersPublish">;
  data: IssueFormData | undefined;
  descriptionLoadState: IssueDescriptionLoadState;
  editorRef: RefObject<EditorRefApi | null>;
  isCreateMoreToggleEnabled: boolean;
  onSubmit: SubmitIssueForm;
  onPublish:
    | ((values: IssueFormData, options?: Pick<IssueFormSubmitOptions, "onRefused">) => Promise<void>)
    | undefined;
  pending: IssueFormCommand | undefined;
};

/** What the form sends when it saves or publishes, and nerve's refusal of it under the form's fields. */
export function useFormSubmission({
  methods,
  use: { isDraft, isStored, subject, seed, offersPublish },
  data,
  descriptionLoadState,
  editorRef,
  isCreateMoreToggleEnabled,
  onSubmit,
  onPublish,
  pending,
}: FormSubmissionInput) {
  const { t } = useTranslation();
  const {
    formState: { dirtyFields },
    reset,
    getValues,
    setError,
  } = methods;
  const refuse = useFormRefusal(FIELDS, TAKEN);
  // The sets the form started with, the work item's own as the modal opened it: a work item's edit sends the changes
  // from them to those the form holds, never from what a read gave the form's data since (P7a spec 2.6, R3).
  const [startSets] = useState(() => pick(getValues(), Object.values(SETS)));
  // The project the form started in, of which what it was opened with is.
  const [startProject] = useState(() => getValues("project_id"));
  /** Whether the form has left that project, and with it the values it was opened with that name something of it. */
  const leftProject = () => (getValues("project_id") ?? null) !== (startProject ?? null);
  // The fields of a stored draft that the form has sent. nerve may have stored them and refused the publish after it,
  // the form still open: what it was opened with is then no longer what is stored, and a field given that value back,
  // which is no edit to the form, is one to the draft. So each goes from then on, as the form holds it.
  const [sent] = useState(() => new Set<IssueFormField>());
  // Another tab changed what the form would save over: nothing is saved until the user says which of the two stays.
  const [conflict, setConflict] = useState<DraftConflict>();
  const keepEdits = () => {
    conflict?.keepEdits();
    // The draft's cycle, say, is of the project it was moved to elsewhere: with this form's project goes what it holds.
    if (conflict && conflict.draft.project_id !== getValues("project_id"))
      for (const field of PROJECT_FIELDS) sent.add(field);
    setConflict(undefined);
  };
  /** nerve's refusal of what the form sent, under the fields it names, else said (R17); a conflict, for the user. */
  const underFields = (error: unknown) => {
    if (error instanceof DraftConflict) setConflict(error);
    else refuse(error, (field, message) => setError(field, { type: "server", message }));
  };

  /**
   * What the form changed, of a work item or of a stored or seeded draft, and what it has sent of a stored one. A draft
   * the form moved to another project than the one it opened with leaves what it held of its project (PROJECT_FIELDS),
   * whatever wrote it since the form opened: those fields go as the form holds them, none unless picked since (P7a spec
   * 2.8, R6).
   */
  const changed = (formData: Partial<IssueFormValues>) => ({
    ...getChangedIssuefields(formData, dirtyFields as { [key: string]: boolean | undefined }),
    ...pick(formData, [...sent, ...(isDraft && leftProject() ? PROJECT_FIELDS : [])]),
  });

  const submissionData = (formData: Partial<IssueFormValues>) => {
    if (!isStored && !seed) return formData;
    // Seeded drafts retain wire fields that the display controls cannot resolve.
    // Only actual edits replace those fields; the command owner merges the seed.
    return {
      ...changed(formData),
      project_id: getValues("project_id"),
      ...(isStored ? { id: subject } : {}),
    };
  };
  /** submissionData, sent now: of a stored draft, its fields are among those sent from then on. */
  const sending = (formData: Partial<IssueFormValues>) => {
    const values = submissionData(formData);
    if (isStored && isDraft) for (const field of ISSUE_FORM_FIELDS) if (Object.hasOwn(values, field)) sent.add(field);
    return values;
  };

  const handleFormSubmit = async (formData: Partial<IssueFormValues>, is_draft_issue = isDraft) => {
    if (descriptionLoadState !== "ready") return;
    // Check if the editor is ready to discard
    if (!editorRef.current?.isEditorReadyToDiscard()) {
      setToast({
        type: TOAST_TYPE.ERROR,
        title: t("error"),
        message: t("editor_is_not_ready_to_discard_changes"),
      });
      return;
    }

    const options = {
      sets: isStored && !isDraft ? setChanges(startSets, formData) : undefined,
      onRefused: underFields,
    };
    // refused, or not sent, the form stays with what it holds
    if (!(await onSubmit(sending(formData), is_draft_issue, options).catch(() => false))) return;
    // the next one starts as the form was opened, but for what names something of a project the form has left
    const values = {
      ...BLANK,
      ...(isCreateMoreToggleEnabled ? pick(data, ISSUE_FORM_FIELDS) : {}),
      ...(leftProject() ? pick(BLANK, fieldsLeft(startProject)) : {}),
      project_id: getValues("project_id"),
    };
    reset(values);
    // the reset does not reach the editor, which holds a document of its own: it shows what the next one sends
    editorRef.current?.setEditorValue(values.description_html);
  };

  const handleMoveToProjects = async () => {
    if (!offersPublish || !onPublish || pending || descriptionLoadState !== "ready") return;
    if (!editorRef.current?.isEditorReadyToDiscard()) {
      setToast({ type: TOAST_TYPE.ERROR, title: t("error"), message: t("editor_is_not_ready_to_discard_changes") });
      return;
    }
    try {
      // nerve's refusal to publish names the cycle or a module under its field as a save's would (P7a spec 2.8, R17)
      await onPublish(sending(getValues()), { onRefused: underFields });
    } catch {
      /* The command owner displays the current refusal; retain the form. */
    }
  };

  return { leftProject, submissionData, handleFormSubmit, handleMoveToProjects, conflict, keepEdits };
}
