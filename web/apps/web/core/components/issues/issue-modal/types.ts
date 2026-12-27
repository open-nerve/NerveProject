/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */

import type { IssueDetail } from "@nerve/api-client";
import { DEFAULT_WORK_ITEM_FORM_VALUES } from "@nerve/constants";
import type { IssueSetChanges } from "@nerve/types";

/** The fields the form offers nothing for until it has a project. */
const IN_A_PROJECT = ["state_id", "parent_id", "cycle_id", "module_ids"] as const;
/** The fields that name something of the work item's project, which nerve refuses in any other. */
export const PROJECT_FIELDS = [...IN_A_PROJECT, "assignee_ids", "label_ids"] as const;
/** The fields that say the same in any project. */
export const OWN_FIELDS = ["project_id", "name", "description_html", "priority", "start_date", "target_date"] as const;
/**
 * The form's fields; what it holds beside them, its copy's source and its id, is no field. Added to one of the lists
 * above, a field is in all that the form does with each, or does not compile until it is said there: what a blank form
 * holds (BLANK), what a creation sends (create-command.tsx), and what a stored draft gives (draft-form.ts).
 */
export const ISSUE_FORM_FIELDS = [...OWN_FIELDS, ...PROJECT_FIELDS] as const;
export type IssueFormField = (typeof ISSUE_FORM_FIELDS)[number];
export type IssueFormValues = Pick<IssueDetail, Exclude<IssueFormField, "project_id">> & { project_id: string | null };
export type IssueFormData = Partial<IssueFormValues> & { id?: string };
/** What a form holds that nothing was given for. */
export const BLANK: Readonly<IssueFormValues> = DEFAULT_WORK_ITEM_FORM_VALUES;
/**
 * The fields a draft's form empties as it leaves the project of projectId for another: those of a project; from no
 * project, all but its assignees and its labels, which it offers there too, and of which its project's own stay
 * (useOwnOfProject).
 */
export const fieldsLeft = (projectId: string | null | undefined): readonly (typeof PROJECT_FIELDS)[number][] =>
  projectId ? PROJECT_FIELDS : IN_A_PROJECT;
/** The fields that are sets: a work item's edit sends what the user changed of each, never the set (IssueSetChanges). */
export const SETS = {
  labels: "label_ids",
  assignees: "assignee_ids",
  modules: "module_ids",
} as const satisfies Record<keyof IssueSetChanges, IssueFormField>;
/** The fields a work item's edit sends as the form holds them: all but its project, which moves apart, and its sets. */
export type IssuePlainField = Exclude<IssueFormField, "project_id" | (typeof SETS)[keyof typeof SETS]>;

/** Which of the form's commands is out: its save, a draft saved by another button than that, a stored draft's publish. */
export type IssueFormCommand = "save" | "save draft" | "publish";
/**
 * Sends what the form holds. Gives whether it was sent and nerve has it: not while another command is out, nor while
 * something it needs is missing; it rejects if nerve refused it, which has been said.
 */
export type SubmitIssueForm = (
  values: Partial<IssueFormValues>,
  is_draft_issue?: boolean,
  options?: IssueFormSubmitOptions
) => Promise<boolean>;

export type IssueDescriptionLoadState = "loading" | "ready" | "error";
/** What the form says of a submission beside its values, for its command; never part of a draft's payload. */
export type IssueFormSubmitOptions = {
  closeAfterSave?: boolean;
  /** A work item's edit's sets: what the user has put in each and taken out since the form's start (P7a 2.6, R3). */
  sets?: IssueSetChanges;
  onRefused?: (error: unknown) => void;
};
