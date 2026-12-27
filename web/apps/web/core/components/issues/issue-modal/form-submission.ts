// oxlint-disable promise/always-return
/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { pick } from "lodash-es";
import { ISSUE_FORM_FIELDS, PROJECT_FIELDS, fieldsLeft } from "./types";
import type {
  IssueFormData,
  IssueFormField,
  IssueFormValues,
  IssueDescriptionLoadState,
  IssueFormSubmitOptions,
} from "./types";
import { useState } from "react";
import type { RefObject } from "react";
import type { UseFormReturn } from "react-hook-form";
// editor
import { DEFAULT_WORK_ITEM_FORM_VALUES } from "@nerve/constants";
import type { EditorRefApi } from "@nerve/editor";
// i18n
import { useTranslation } from "@nerve/i18n";
import { TOAST_TYPE, setToast } from "@nerve/propel/toast";
import type { IssueSetChanges } from "@nerve/types";
// hooks
import { getChangedIssuefields } from "@nerve/utils";
import { useFormRefusal } from "@/hooks/use-form-refusal";
import { setChange } from "@/lib/set-change";

const SETS = { labels: "label_ids", assignees: "assignee_ids", modules: "module_ids" } as const;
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
  data: IssueFormData | undefined;
  hasDraftSeed: boolean;
  isDraft: boolean;
  descriptionLoadState: IssueDescriptionLoadState;
  editorRef: RefObject<EditorRefApi | null>;
  isCreateMoreToggleEnabled: boolean;
  onSubmit: (
    values: Partial<IssueFormValues>,
    is_draft_issue?: boolean,
    options?: IssueFormSubmitOptions
  ) => Promise<void>;
  onPublish:
    | ((values: IssueFormData, options?: Pick<IssueFormSubmitOptions, "onRefused">) => Promise<void>)
    | undefined;
  isPending: boolean;
};

/** What the form sends when it saves or publishes, and nerve's refusal of it under the form's fields. */
export function useFormSubmission({
  methods,
  data,
  hasDraftSeed,
  isDraft,
  descriptionLoadState,
  editorRef,
  isCreateMoreToggleEnabled,
  onSubmit,
  onPublish,
  isPending,
}: FormSubmissionInput) {
  const { t } = useTranslation();
  // states
  const [isMoving, setIsMoving] = useState<boolean>(false);
  const {
    formState: { isSubmitting, dirtyFields },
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
  /** nerve's refusal of what the form sent, under the fields it names, else said (R17). */
  const underFields = (error: unknown) =>
    refuse(error, (field, message) => setError(field, { type: "server", message }));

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
    if (!data?.id && !hasDraftSeed) return formData;
    // Seeded drafts retain wire fields that the display controls cannot resolve.
    // Only actual edits replace those fields; the command owner merges the seed.
    return {
      ...changed(formData),
      project_id: getValues("project_id"),
      ...(data?.id ? { id: data.id } : {}),
      // A draft is saved whole, its description as the form holds it; a work item's goes only once the user edited it,
      // as any field, so that one written elsewhere since the form opened stays.
      ...(data?.id && isDraft ? { description_html: formData.description_html ?? "<p></p>" } : {}),
    };
  };
  /** submissionData, sent now: of a stored draft, its fields are among those sent from then on. */
  const sending = (formData: Partial<IssueFormValues>) => {
    const values = submissionData(formData);
    if (data?.id && isDraft) for (const field of ISSUE_FORM_FIELDS) if (Object.hasOwn(values, field)) sent.add(field);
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

    await onSubmit(sending(formData), is_draft_issue, {
      sets: data?.id && !isDraft ? setChanges(startSets, formData) : undefined,
      onRefused: underFields,
    })
      .then(() => {
        // the next one starts as the form was opened, but for what names something of a project the form has left
        const values = {
          ...DEFAULT_WORK_ITEM_FORM_VALUES,
          ...(isCreateMoreToggleEnabled ? pick(data, ISSUE_FORM_FIELDS) : {}),
          ...(leftProject() ? pick(DEFAULT_WORK_ITEM_FORM_VALUES, fieldsLeft(startProject)) : {}),
          project_id: getValues("project_id"),
        };
        reset(values);
        // the reset does not reach the editor, which holds a document of its own: it shows what the next one sends
        editorRef.current?.setEditorValue(values.description_html);
      })
      .catch(() => undefined);
  };

  const handleMoveToProjects = async () => {
    if (!data?.id || !onPublish || isMoving || isSubmitting || isPending || descriptionLoadState !== "ready") return;
    if (!editorRef.current?.isEditorReadyToDiscard()) {
      setToast({ type: TOAST_TYPE.ERROR, title: t("error"), message: t("editor_is_not_ready_to_discard_changes") });
      return;
    }
    setIsMoving(true);
    try {
      // nerve's refusal to publish names the cycle or a module under its field as a save's would (P7a spec 2.8, R17)
      await onPublish(sending(getValues()), { onRefused: underFields });
    } catch {
      /* The command owner displays the current refusal; retain the form. */
    } finally {
      setIsMoving(false);
    }
  };

  return { isMoving, leftProject, submissionData, handleFormSubmit, handleMoveToProjects };
}
