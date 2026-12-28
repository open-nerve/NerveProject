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
import type { IssueSetChanges } from "@nerve/types";
// hooks
import { getChangedIssuefields } from "@nerve/utils";
import { useEditorReady } from "@/hooks/editor/use-editor-ready";
import { useFormRefusal } from "@/hooks/use-form-refusal";
import { problemCode } from "@/lib/api-error";
import { DraftConflict } from "@/lib/draft-input";
import { PROJECT_FIELDS } from "@/lib/project-fields";
import { setChange } from "@/lib/set-change";
import { useFollowedDraft, type StoredDraft } from "./followed-draft";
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

/** An ended cycle only the cycle can be (P7a spec 2.6, R17). */
const TAKEN: Readonly<Record<string, IssueFormField>> = { "planning.cycle_completed": "cycle_id" };

type FormSubmissionInput = {
  methods: UseFormReturn<IssueFormValues>;
  use: Pick<IssueModalUse, "isDraft" | "isStored" | "subject" | "seed" | "offersPublish">;
  /** The stored draft the form edits, and what hears that nerve has it no longer. */
  stored: StoredDraft | undefined;
  onGone: () => void;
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
  stored,
  onGone,
  data,
  descriptionLoadState,
  editorRef,
  isCreateMoreToggleEnabled,
  onSubmit,
  onPublish,
  pending,
}: FormSubmissionInput) {
  const editorReady = useEditorReady();
  const {
    formState: { dirtyFields },
    reset,
    getValues,
    setError,
  } = methods;
  const refuse = useFormRefusal(ISSUE_FORM_FIELDS, TAKEN);
  // The sets the form started with, the work item's own as the modal opened it: a work item's edit sends the changes
  // from them to those the form holds, never from what a read gave the form's data since (P7a spec 2.6, R3).
  const [startSets] = useState(() => pick(getValues(), Object.values(SETS)));
  const { homeProject, leftProject, backHome, isMoving, keep, take } = useFollowedDraft({ methods, stored, editorRef });
  // Another tab changed what the form would save over: nothing is saved until the user says which of the two stays.
  const [conflict, setConflict] = useState<DraftConflict>();
  /** The user's answer to the conflict: his edits stay, or what was changed elsewhere takes their place. */
  const settled = (answer: typeof keep) => () => {
    if (conflict) answer(conflict);
    setConflict(undefined);
  };
  /**
   * nerve's refusal of what the form sent, under the fields it names, else said (R17); a conflict, for the user, and a
   * draft that nerve has no longer, whose form is then of a new one.
   */
  const underFields = (error: unknown) => {
    if (error instanceof DraftConflict) setConflict(error);
    else if (stored && problemCode(error) === "issue.draft_not_found") {
      setConflict(undefined);
      onGone();
    } else refuse(error, (field, message) => setError(field, { type: "server", message }));
  };

  /**
   * What the form changed, of a work item or of a stored or seeded draft. A draft the form moves to another project than
   * it is stored in leaves what it held of that (PROJECT_FIELDS), whatever wrote it: those fields go as the form holds
   * them, none unless picked since (P7a spec 2.8, R6).
   */
  const changed = (formData: Partial<IssueFormValues>) => ({
    ...getChangedIssuefields(formData, dirtyFields as { [key: string]: boolean | undefined }),
    ...pick(formData, isDraft && isMoving() ? PROJECT_FIELDS : []),
  });

  const submissionData = (formData: Partial<IssueFormValues>) => {
    if (!isStored && !seed) return formData;
    // Seeded drafts retain wire fields that the display controls cannot resolve.
    // Only actual edits replace those fields; the command owner merges the seed.
    return {
      ...changed(formData),
      // a stored draft's is an edit like the others: another tab may have moved it, which the form then keeps
      ...(stored && !isMoving() ? {} : { project_id: getValues("project_id") }),
      ...(isStored ? { id: subject } : {}),
    };
  };

  const handleFormSubmit = async (formData: Partial<IssueFormValues>, is_draft_issue = isDraft) => {
    if (descriptionLoadState !== "ready") return;
    if (!editorReady(editorRef.current, "save")) return;

    const options = {
      sets: isStored && !isDraft ? setChanges(startSets, formData) : undefined,
      onRefused: underFields,
    };
    // refused, or not sent, the form stays with what it holds
    if (!(await onSubmit(submissionData(formData), is_draft_issue, options).catch(() => false))) return;
    // the next one starts as the form was opened, but for what names something of a project the form has left
    const values = {
      ...BLANK,
      ...(isCreateMoreToggleEnabled ? pick(data, ISSUE_FORM_FIELDS) : {}),
      ...(leftProject() ? pick(BLANK, fieldsLeft(homeProject)) : {}),
      project_id: getValues("project_id"),
    };
    reset(values);
    // the reset does not reach the editor, which holds a document of its own: it shows what the next one sends
    editorRef.current?.setEditorValue(values.description_html);
  };

  const handleMoveToProjects = async () => {
    if (!offersPublish || !onPublish || pending || descriptionLoadState !== "ready") return;
    if (!editorReady(editorRef.current, "save")) return;
    try {
      // nerve's refusal to publish names the cycle or a module under its field as a save's would (P7a spec 2.8, R17)
      await onPublish(submissionData(getValues()), { onRefused: underFields });
    } catch {
      /* The command owner displays the current refusal; retain the form. */
    }
  };

  return {
    leftProject,
    backHome,
    submissionData,
    handleFormSubmit,
    handleMoveToProjects,
    conflict,
    keepEdits: settled(keep),
    takeLatest: settled(take),
  };
}
