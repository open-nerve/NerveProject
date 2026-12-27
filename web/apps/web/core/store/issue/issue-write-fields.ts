/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { IntakeIssueUpdate, Issue, IssueCreate, IssueDetail, IssueUpdate } from "@nerve/api-client";
import type { IssueChange } from "@nerve/types";
import { ForeseenRefusal } from "@/lib/api-error";
import { assigneesAfter } from "@/lib/assignee-set";
import { modulesAfter } from "@/lib/planning-directory";

/** The fields of a creation the web sends; whatever else the caller passed stays out of the request. */
export const createBody = (input: IssueCreate): IssueCreate => ({
  name: input.name,
  description_html: input.description_html,
  state_id: input.state_id,
  priority: input.priority,
  assignee_ids: input.assignee_ids,
  label_ids: input.label_ids,
  start_date: input.start_date,
  target_date: input.target_date,
  parent_id: input.parent_id,
  cycle_id: input.cycle_id,
  module_ids: input.module_ids,
});

/** The fields of an update the web sends. */
export const updateBody = (input: IssueUpdate): IssueUpdate => ({
  name: input.name,
  description_html: input.description_html,
  state_id: input.state_id,
  priority: input.priority,
  assignee_ids: input.assignee_ids,
  add_assignee_ids: input.add_assignee_ids,
  remove_assignee_ids: input.remove_assignee_ids,
  label_ids: input.label_ids,
  add_label_ids: input.add_label_ids,
  remove_label_ids: input.remove_label_ids,
  sort_order: input.sort_order,
  start_date: input.start_date,
  target_date: input.target_date,
  parent_id: input.parent_id,
  cycle_id: input.cycle_id,
  module_ids: input.module_ids,
  add_module_ids: input.add_module_ids,
  remove_module_ids: input.remove_module_ids,
});

/**
 * The content change of a work item in its project's intake, from an update's request (updateBody): the fields nerve
 * takes of one (IntakeIssueUpdate, C9); any other field given fails it before it is sent, refused as nerve refuses a
 * change of a work item in triage (issue.in_triage), so said in its sentence.
 */
export function intakeUpdateBody(body: IssueUpdate): IntakeIssueUpdate {
  const { name, description_html, priority, target_date, ...sets } = body;
  const { assignee_ids, add_assignee_ids, remove_assignee_ids, label_ids, add_label_ids, remove_label_ids, ...other } =
    sets;
  if (Object.values(other).some((value) => value !== undefined)) throw new ForeseenRefusal("issue.in_triage");
  return {
    name,
    description_html,
    priority,
    target_date,
    assignee_ids,
    add_assignee_ids,
    remove_assignee_ids,
    label_ids,
    add_label_ids,
    remove_label_ids,
  };
}

/**
 * A change's request, worked out in its turn from the work item then held: each field named, the modules and the
 * assignees' additions and removals as the whole sets they make of the sets it holds (P5b spec 2.6, R20), a whole set
 * of assignees as given, whatever else a caller slipped into the change left out.
 */
export const changeBody = (
  change: IssueChange,
  held: { readonly assignee_ids: readonly string[]; readonly module_ids: readonly string[] }
): IssueUpdate => ({
  name: change.name,
  description_html: change.description_html,
  state_id: change.state_id,
  priority: change.priority,
  assignee_ids: change.assignees ? assigneesAfter(held.assignee_ids, change.assignees) : change.assignee_ids,
  label_ids: change.label_ids,
  sort_order: change.sort_order,
  start_date: change.start_date,
  target_date: change.target_date,
  parent_id: change.parent_id,
  cycle_id: change.cycle_id,
  module_ids: change.modules ? modulesAfter(held.module_ids, change.modules) : undefined,
});

const wordsOf = (html: string) => new DOMParser().parseFromString(html, "text/html").body.textContent;

/**
 * Whether the work item, read after a change of it that brought no answer, is as the change makes it of the one held. A
 * text counts as made in nerve's own writing of it too, which is seldom the one sent, as it has the words sent.
 */
export function isMade(body: IssueUpdate, held: Issue, read: IssueDetail): boolean {
  const { name, description_html: text, assignee_ids, label_ids, module_ids, ...rest } = body;
  const { add_assignee_ids, remove_assignee_ids, add_label_ids, remove_label_ids, ...others } = rest;
  const { add_module_ids, remove_module_ids, ...fields } = others;
  const before = "description_html" in held ? held.description_html : undefined;
  const sets: [now: string[], whole?: string[], add?: string[], remove?: string[]][] = [
    [read.assignee_ids, assignee_ids, add_assignee_ids, remove_assignee_ids],
    [read.label_ids, label_ids, add_label_ids, remove_label_ids],
    [read.module_ids, module_ids, add_module_ids, remove_module_ids],
  ];
  return (
    (name === undefined || name.trim() === read.name) &&
    (text === undefined ||
      text === read.description_html ||
      (before !== read.description_html && wordsOf(text) === wordsOf(read.description_html))) &&
    sets.every(
      ([now, whole, add = [], remove = []]) =>
        (!whole || (whole.length === now.length && whole.every((id) => now.includes(id)))) &&
        add.every((id) => now.includes(id)) &&
        !remove.some((id) => now.includes(id))
    ) &&
    Object.entries(fields).every(
      ([field, value]) => value === undefined || value === read[field as keyof typeof fields]
    )
  );
}

/**
 * The fields a held list's membership and display depend on, as one comparable value: the root's observed reads and
 * the writes' confirmation compare the same snapshot.
 */
export const membershipFields = (issue: Issue): string =>
  JSON.stringify([
    issue.project_id,
    issue.workspace_id,
    issue.name,
    issue.sort_order,
    issue.state_id,
    issue.priority,
    issue.label_ids,
    issue.assignee_ids,
    issue.cycle_id,
    issue.module_ids,
    issue.parent_id,
    issue.created_by_id,
    issue.start_date,
    issue.target_date,
    issue.archived_at,
    issue.sub_issues_count,
    issue.link_count,
    issue.attachment_count,
  ]);
