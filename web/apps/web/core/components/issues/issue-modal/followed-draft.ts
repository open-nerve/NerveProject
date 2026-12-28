/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useEffect, useState, type RefObject } from "react";
import { isEqual, pick, union } from "lodash-es";
import type { UseFormReturn } from "react-hook-form";
import type { Draft } from "@nerve/api-client";
import type { EditorRefApi } from "@nerve/editor";
import type { DraftBase, DraftConflict } from "@/lib/draft-input";
import { PROJECT_FIELDS } from "@/lib/project-fields";
import { draftFormData } from "./draft-form";
import { BLANK, ISSUE_FORM_FIELDS, type IssueFormField, type IssueFormValues } from "./types";

/** A stored draft as nerve has it by now, as far as this tab knows, and what its form's edits stand on. */
export type StoredDraft = { draft: Draft; base: DraftBase };

type FollowedDraftInput = {
  methods: UseFormReturn<IssueFormValues>;
  /** The draft the form edits; none for any other form. */
  stored: StoredDraft | undefined;
  editorRef: RefObject<EditorRefApi | null>;
};

/** The form's fields as the draft has them. */
function valuesOf(draft: Draft): IssueFormValues {
  const given = draftFormData(draft);
  const values = Object.fromEntries(ISSUE_FORM_FIELDS.map((field) => [field, given[field] ?? BLANK[field]]));
  return { ...(values as IssueFormValues), project_id: draft.project_id };
}
/** The draft's project, and what names something of it. */
const OF_PROJECT = ["project_id", ...PROJECT_FIELDS] as const;
const isOfProject = (field: IssueFormField) => (OF_PROJECT as readonly IssueFormField[]).includes(field);

/**
 * Keeps a stored draft's form on the draft as another tab, or the form's own save, leaves it: each field that the user
 * has not edited shows what the draft has by now, so that what is published is what the form shows, and an edited one
 * keeps the edit, an edit of what the draft then has. One that was changed elsewhere too stays as it is until the save,
 * which asks the user (DraftConflict): keep saves the edits over the change, take puts the draft's in their place, and
 * neither touches what is not in the conflict. The draft's project goes with all that names something of it.
 */
export function useFollowedDraft({ methods, stored, editorRef }: FollowedDraftInput) {
  const { getValues, setValue, resetField, getFieldState, register } = methods;
  // What each field is an edit of: the form's own defaults, which it does not tell.
  const [defaults] = useState(() => (stored ? valuesOf(stored.draft) : { ...getValues() }));
  // The project the form started in, or followed its draft to, with what it held of it, which is there again once the
  // user is back. The form's own save in another is no such move: it is the user's still, to undo.
  const [home, setHome] = useState(() => pick(defaults, OF_PROJECT));
  const isIn = (project: string | null | undefined) => (getValues("project_id") ?? null) === (project ?? null);
  const leftProject = () => !isIn(home.project_id);

  /** Puts value in the field: an edit, unless it is what the field is an edit of. */
  const show = (field: IssueFormField, value: unknown) => {
    // a field no control shows is not reset unless it is registered
    register(field);
    resetField(field, { defaultValue: defaults[field] as never });
    if (!isEqual(value, defaults[field])) setValue(field, value as never, { shouldDirty: true });
  };
  /** The field is an edit of what the draft has from now on, or that itself. */
  const rebase = <F extends IssueFormField>(field: F, latest: IssueFormValues, keepsEdit: boolean) => {
    const edit = getValues(field);
    defaults[field] = latest[field];
    show(field, keepsEdit ? edit : latest[field]);
    // the editor holds a document of its own
    if (field === "description_html" && !keepsEdit) editorRef.current?.setEditorValue(latest.description_html);
  };

  const draft = stored?.draft;
  useEffect(() => {
    if (!stored) return;
    const { draft: now, base } = stored;
    const latest = valuesOf(now);
    const isEdited = (field: IssueFormField) => getFieldState(field).isDirty || (isOfProject(field) && leftProject());
    const isMovedElsewhere = !base.knows(now, "project_id");
    // Under an edit that names something of the project it left: the save asks which of the two the draft is to be in.
    const isAsked = isMovedElsewhere && OF_PROJECT.some(isEdited);
    for (const field of ISSUE_FORM_FIELDS) {
      const isKnown = base.knows(now, field);
      if ((isAsked && isOfProject(field)) || (isKnown && isEqual(defaults[field], latest[field]))) continue;
      const keepsEdit = isEdited(field);
      if (keepsEdit && !isKnown && !isEqual(getValues(field), latest[field])) continue;
      rebase(field, latest, keepsEdit);
      base.standOn(now, [field]);
    }
    if (!isAsked && (isMovedElsewhere || latest.project_id === home.project_id)) setHome(pick(latest, OF_PROJECT));
    // What the draft is now is all that it follows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft]);

  return {
    /** The project the form came from: the one it started in, or followed its draft to. */
    homeProject: home.project_id,
    /** Whether the form has left that project, and with it the values that name something of it. */
    leftProject,
    /** Shows again what the form held of that project, as the user is back in it. */
    backHome: () => {
      for (const field of PROJECT_FIELDS) show(field, home[field]);
    },
    /** Whether the form is in another project than the draft is stored in: all that names something of its own goes. */
    isMoving: () => !isIn(defaults.project_id),
    /** The conflict's edits stay, to be saved over what was changed elsewhere. */
    keep: (conflict: DraftConflict) => {
      conflict.keepEdits();
      if (!stored) return;
      const latest = valuesOf(conflict.draft);
      for (const field of conflict.fields) rebase(field, latest, true);
    },
    /** What was changed elsewhere takes the place of the conflict's edits: with the project, all that is of it. */
    take: ({ fields }: DraftConflict) => {
      if (!stored) return;
      const latest = valuesOf(stored.draft);
      const taken = fields.includes("project_id") ? union(fields, OF_PROJECT) : fields;
      for (const field of taken) rebase(field, latest, false);
      if (fields.includes("project_id")) setHome(pick(latest, OF_PROJECT));
      stored.base.standOn(stored.draft, taken);
    },
  };
}
